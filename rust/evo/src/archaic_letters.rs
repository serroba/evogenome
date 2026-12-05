//! `evo build archaic-letters`: the Altai Neandertal and the Denisovan letter by letter on GRCh38, so the site can
//! show them next to each other and next to the human reference, anywhere along the genome and at any zoom.
//!
//! Their letters were called against the old human reference hg19/GRCh37; their compact copies (`evo build calls`,
//! calls.rs) keep every confident letter. This step moves each letter to GRCh38 with UCSC's chain file
//! (liftover.rs), then for every GRCh38 chromosome writes:
//!
//!   <build>/archaic/letters/<who>/<chrom>.arc   which letters were read, and every one that is not two copies of
//!                                               the GRCh38 reference letter (the format is below)
//!   <build>/archaic/letters/windows.json        per pair of the three (the reference, Neandertal, Denisovan) and
//!                                               window of WINDOW letters: letters both read, and letters that differ
//!   <build>/archaic/letters/index.json          who, what was kept, and where it all came from
//!   <build>/compare/<a>__<b>.json               the "Compare two" chapter's matched genes for each pair: every
//!                                               protein-coding gene with itself, and how alike its two proteins are
//!
//! A letter counts as read when the genome's call there is confident (calls.rs), is one single-letter call, and the
//! letter has a place on GRCh38 where the reference is A, C, G or T. A letter is "different" in a pair when both read
//! it and their two copies are not the same two letters. In the proteins, a codon with a letter not read, or whose
//! two copies differ, reads as X and is not compared.
//!
//! An .arc file (little-endian):
//!   bytes 0..8      "EVOARC1\0"
//!   bytes 8..12     the chromosome's length, n
//!   bytes 12..16    letters per block, B (the last block may be shorter)
//!   bytes 16..20    the number of blocks, k = ceil(n / B)
//!   then k + 1 offsets (u32, from the start of the file): block i is bytes offset[i]..offset[i + 1]
//!   each block: the number of stretches not read, g (u32); the number of letters kept, s (u32); then g × (start,
//!   end) (u32 each, 0-based, end exclusive, inside the block); then s × (position (u32), copies (u8)), in order.
//!   copies = 4 × first + second, letters A=0, C=1, G=2, T=3, the smaller first.
//! So a reader fetches the head once, then only the blocks it shows (web/src/data.ts).
//!
//! <build> is $EVOGENOME_DATA_DIR/build/v0.

use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};

use serde_json::{json, Map, Value};

use crate::build_calls::{clock, thousands, CHROMS};
use crate::calls::{Calls, Held, References};
use crate::liftover::{primary, Lift};
use crate::{genetics, gzip, letters, provenance};

pub const MAGIC: &[u8; 8] = b"EVOARC1\0";
pub const BLOCK: u32 = 1 << 20;
pub const WINDOW: u32 = 100_000;
/// The two archaic genomes: their folder under calls/, and their name on the site.
pub const WHO: [(&str, &str); 2] = [("Altai", "neandertal"), ("Denisova", "denisovan")];
/// The pairs compared, by index into [reference, WHO...]; the first of each is the one named first in its file.
const PAIRS: [(usize, usize); 3] = [(0, 1), (0, 2), (1, 2)];
const SLUGS: [&str; 3] = ["human", WHO[0].1, WHO[1].1];

fn invalid(msg: impl Into<String>) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, msg.into())
}

fn code(letter: u8) -> Option<u8> {
    match letter.to_ascii_uppercase() {
        b'A' => Some(0),
        b'C' => Some(1),
        b'G' => Some(2),
        b'T' => Some(3),
        _ => None,
    }
}

fn complement(letter: u8) -> u8 {
    match letter {
        b'A' => b'T',
        b'C' => b'G',
        b'G' => b'C',
        b'T' => b'A',
        x => x,
    }
}

/// The copies byte of two letters, or None if either is not A, C, G or T.
pub fn copies(a: u8, b: u8) -> Option<u8> {
    let (x, y) = (code(a)?, code(b)?);
    Some(4 * x.min(y) + x.max(y))
}

/// The two letters of a copies byte.
pub fn letters_of(c: u8) -> (u8, u8) {
    (b"ACGT"[(c >> 2 & 3) as usize], b"ACGT"[(c & 3) as usize])
}

// ---------- one genome along one chromosome ----------

/// Which letters of a chromosome were read (one bit each), and the letters kept.
pub struct Chrom {
    pub length: u32,
    read: Vec<u64>,
    /// (position, copies), in order of position once `finish` has run
    pub sites: Vec<(u32, u8)>,
}

impl Chrom {
    pub fn new(length: u32) -> Chrom {
        Chrom { length, read: vec![0; (length as usize).div_ceil(64)], sites: Vec::new() }
    }

    pub fn set_read(&mut self, p: u32) {
        self.read[(p / 64) as usize] |= 1 << (p % 64);
    }

    pub fn is_read(&self, p: u32) -> bool {
        self.read.get((p / 64) as usize).is_some_and(|w| w >> (p % 64) & 1 == 1)
    }

    /// Sorts the letters kept; where two old letters moved to the same place, the first one stays.
    pub fn finish(&mut self) {
        self.sites.sort_by_key(|s| s.0);
        self.sites.dedup_by_key(|s| s.0);
    }

    /// The first position in [from, to) whose bit is `value`, or `to`.
    fn next(&self, mut p: u32, to: u32, value: bool) -> u32 {
        while p < to {
            let w = self.read[(p / 64) as usize];
            let w = (if value { w } else { !w }) >> (p % 64);
            if w != 0 {
                return (p + w.trailing_zeros()).min(to);
            }
            p = (p / 64 + 1) * 64;
        }
        to
    }

    /// The stretches of [from, to) that were not read.
    pub fn gaps(&self, from: u32, to: u32) -> Vec<(u32, u32)> {
        let mut out = Vec::new();
        let mut p = from;
        while p < to {
            let s = self.next(p, to, false);
            if s >= to {
                break;
            }
            let e = self.next(s, to, true);
            out.push((s, e));
            p = e;
        }
        out
    }

    /// How many letters of [from, to) were read.
    pub fn count_read(&self, from: u32, to: u32) -> u64 {
        let gaps: u64 = self.gaps(from, to).iter().map(|&(s, e)| u64::from(e - s)).sum();
        u64::from(to - from) - gaps
    }

    /// The .arc file.
    pub fn bytes(&self) -> Vec<u8> {
        let k = self.length.div_ceil(BLOCK);
        let mut blocks: Vec<Vec<u8>> = Vec::with_capacity(k as usize);
        let mut si = 0;
        for b in 0..k {
            let (from, to) = (b * BLOCK, ((b + 1) * BLOCK).min(self.length));
            let gaps = self.gaps(from, to);
            let first = si;
            while si < self.sites.len() && self.sites[si].0 < to {
                si += 1;
            }
            let mut out = Vec::with_capacity(8 + 8 * gaps.len() + 5 * (si - first));
            out.extend((gaps.len() as u32).to_le_bytes());
            out.extend(((si - first) as u32).to_le_bytes());
            for (s, e) in gaps {
                out.extend(s.to_le_bytes());
                out.extend(e.to_le_bytes());
            }
            for &(p, c) in &self.sites[first..si] {
                out.extend(p.to_le_bytes());
                out.push(c);
            }
            blocks.push(out);
        }
        let head = 20 + 4 * (k as usize + 1);
        let mut out = Vec::with_capacity(head + blocks.iter().map(Vec::len).sum::<usize>());
        out.extend(MAGIC);
        out.extend(self.length.to_le_bytes());
        out.extend(BLOCK.to_le_bytes());
        out.extend(k.to_le_bytes());
        let mut at = head as u32;
        out.extend(at.to_le_bytes());
        for b in &blocks {
            at += b.len() as u32;
            out.extend(at.to_le_bytes());
        }
        for b in blocks {
            out.extend(b);
        }
        out
    }

    /// Reads an .arc file back.
    #[cfg(test)]
    pub fn from_bytes(f: &[u8]) -> io::Result<Chrom> {
        let word = |at: usize| -> io::Result<u32> {
            f.get(at..at + 4).map(|b| u32::from_le_bytes([b[0], b[1], b[2], b[3]])).ok_or_else(|| invalid("an .arc file cut short"))
        };
        if f.get(..8) != Some(MAGIC.as_slice()) {
            return Err(invalid("not an .arc file"));
        }
        let (length, block, k) = (word(8)?, word(12)?, word(16)?);
        if block == 0 || k != length.div_ceil(block) {
            return Err(invalid("an .arc file with a bad head"));
        }
        let mut c = Chrom::new(length);
        c.read.fill(u64::MAX);
        for b in 0..k as usize {
            let (mut at, end) = (word(20 + 4 * b)? as usize, word(24 + 4 * b)? as usize);
            let (g, s) = (word(at)? as usize, word(at + 4)? as usize);
            at += 8;
            if at + 8 * g + 5 * s != end {
                return Err(invalid(format!("block {b} of an .arc file has the wrong size")));
            }
            for _ in 0..g {
                let (s, e) = (word(at)?, word(at + 4)?);
                if s >= e || e > length {
                    return Err(invalid(format!("a bad stretch in block {b} of an .arc file")));
                }
                for p in s..e {
                    c.read[(p / 64) as usize] &= !(1 << (p % 64));
                }
                at += 8;
            }
            for _ in 0..s {
                c.sites.push((word(at)?, f[at + 4]));
                at += 5;
            }
        }
        Ok(c)
    }
}

// ---------- the build ----------

pub struct Options {
    /// GRCh38 chromosomes to build
    pub chroms: Vec<String>,
}

impl Default for Options {
    fn default() -> Self {
        Options { chroms: CHROMS.map(String::from).to_vec() }
    }
}

struct Paths {
    chain: PathBuf,
    grch37: PathBuf,
    calls: PathBuf,
    human: PathBuf,
    out: PathBuf,
    compare: PathBuf,
}

impl Paths {
    fn new(data: &Path) -> Paths {
        let build = data.join("build").join("v0");
        Paths {
            chain: data.join("raw/ucsc/liftOver/hg19ToHg38.over.chain.gz"),
            grch37: build.join("reference").join("GRCh37"),
            calls: build.join("calls"),
            human: build.join("human"),
            out: build.join("archaic").join("letters"),
            compare: build.join("compare"),
        }
    }
}

/// Moves every confident letter of one old chromosome (`calls`) that has a place on new chromosome `chrom`, whose
/// reference letters are `ref38`, into `into`.
fn lift_into(calls: &mut Calls, blocks: &[crate::liftover::Block], ref38: &[u8], into: &mut Chrom) -> io::Result<()> {
    let ref19 = calls.reference_letters();
    let mut k = 0;
    while let Some(run) = calls.next_run()? {
        let (s, e) = (run.start - 1, run.start - 1 + run.len); // 0-based
        while k < blocks.len() && blocks[k].t + blocks[k].len <= s {
            k += 1;
        }
        for b in blocks[k..].iter().take_while(|b| b.t < e) {
            for t in s.max(b.t)..e.min(b.t + b.len) {
                let q = b.to_q(t) as usize;
                let Some(&r38) = ref38.get(q) else { continue };
                let Some(&r19) = ref19.get(t as usize) else { continue };
                if code(r38).is_none() || code(r19).is_none() {
                    continue;
                }
                let flip = |x: u8| if b.minus { complement(x.to_ascii_uppercase()) } else { x.to_ascii_uppercase() };
                let (x, y) = match run.held {
                    Held::Same => (flip(r19), flip(r19)),
                    Held::One(a) => (flip(r19), flip(a)),
                    Held::Both(a) => (flip(a), flip(a)),
                    Held::Other => continue,
                };
                let Some(c) = copies(x, y) else { continue };
                into.set_read(q as u32);
                if Some(c) != copies(r38, r38) {
                    into.sites.push((q as u32, c));
                }
            }
        }
    }
    Ok(())
}

/// The reference as a genome: every A, C, G or T read, two copies of itself.
fn reference_genome(ref38: &[u8]) -> Chrom {
    let mut c = Chrom::new(ref38.len() as u32);
    for (p, &l) in ref38.iter().enumerate() {
        if code(l).is_some() {
            c.set_read(p as u32);
        }
    }
    c
}

/// Per window: letters both read, and letters both read whose copies differ.
fn windows(x: &Chrom, y: &Chrom, ref38: &[u8]) -> Vec<[u64; 2]> {
    let n = x.length;
    let mut out: Vec<[u64; 2]> = (0..n.div_ceil(WINDOW)).map(|_| [0, 0]).collect();
    let mut both = Chrom::new(n);
    for (w, (a, b)) in both.read.iter_mut().zip(x.read.iter().zip(&y.read)) {
        *w = a & b;
    }
    for (i, o) in out.iter_mut().enumerate() {
        let from = i as u32 * WINDOW;
        o[0] = both.count_read(from, (from + WINDOW).min(n));
    }
    let at = |c: &Chrom, p: u32| -> Option<u8> {
        let k = c.sites.binary_search_by_key(&p, |s| s.0).ok()?;
        Some(c.sites[k].1)
    };
    let mut ps: Vec<u32> = x.sites.iter().chain(&y.sites).map(|s| s.0).collect();
    ps.sort_unstable();
    ps.dedup();
    for p in ps {
        if !both.is_read(p) {
            continue;
        }
        let same = copies(ref38[p as usize], ref38[p as usize]);
        if at(x, p).or(same) != at(y, p).or(same) {
            out[(p / WINDOW) as usize][1] += 1;
        }
    }
    out
}

/// A gene's protein as one genome carries it: a codon with a letter not read, or whose copies differ, is X.
fn protein(g: &Chrom, ref38: &[u8], cds: &[(u32, u32)], minus: bool, table: u32) -> String {
    let mut letters = Vec::new();
    for &(s, e) in cds {
        for p in s..e.min(g.length) {
            let r = ref38[p as usize].to_ascii_uppercase();
            letters.push(if !g.is_read(p) {
                b'N'
            } else {
                match g.sites.binary_search_by_key(&p, |s| s.0) {
                    Ok(k) => match letters_of(g.sites[k].1) {
                        (a, b) if a == b => a,
                        _ => b'N',
                    },
                    Err(_) => r,
                }
            });
        }
    }
    if minus {
        letters = genetics::revcomp(&letters);
    }
    genetics::translate(&letters, table)
}

/// Building blocks compared (neither X) and how many of them are the same.
fn alike(a: &str, b: &str) -> (u64, u64) {
    let (mut n, mut same) = (0, 0);
    for (x, y) in a.bytes().zip(b.bytes()) {
        if x != b'X' && y != b'X' {
            n += 1;
            same += u64::from(x == y);
        }
    }
    (n, same)
}

fn span(v: &Value) -> Option<(u32, u32)> {
    Some((v.get(0)?.as_u64()? as u32, v.get(1)?.as_u64()? as u32))
}

pub fn run(o: &Options, data: &Path, log: &mut impl Write) -> io::Result<()> {
    let paths = Paths::new(data);
    let chain = fs::read(&paths.chain).map_err(|e| io::Error::new(e.kind(), format!("{}: {e}", paths.chain.display())))?;
    let lift = Lift::parse(&String::from_utf8_lossy(&gzip::gunzip(&chain).map_err(invalid)?), primary)?;
    let mut win = vec![Map::new(); PAIRS.len()];
    let mut matches: Vec<Vec<Value>> = vec![Vec::new(); PAIRS.len()];
    let mut proteins = [0u64; 3];
    let mut kept: Vec<Map<String, Value>> = vec![Map::new(); WHO.len()];
    let mut inputs = vec![paths.chain.clone()];
    for chrom in &o.chroms {
        let ref38 = letters::read(&paths.human.join("seq"), chrom)?;
        let mut genomes = vec![reference_genome(&ref38)];
        let mut refs = References::new(&paths.grch37);
        for (who, _) in WHO {
            let mut g = Chrom::new(ref38.len() as u32);
            for old in lift.sources(chrom) {
                let path = paths.calls.join(who).join(format!("{old}.calls"));
                if !path.exists() {
                    continue;
                }
                let mut calls = Calls::open(&path.to_string_lossy(), &mut refs)?;
                lift_into(&mut calls, lift.between(&old, chrom), &ref38, &mut g)?;
                inputs.push(path);
            }
            g.finish();
            genomes.push(g);
        }
        for (i, (who, _)) in WHO.iter().enumerate() {
            let g = &genomes[i + 1];
            let file = paths.out.join(who).join(format!("{chrom}.arc"));
            fs::create_dir_all(file.parent().unwrap_or(&paths.out))?;
            let part = file.with_extension("part");
            fs::write(&part, g.bytes())?;
            fs::rename(&part, &file)?;
            let read = g.count_read(0, g.length);
            let one = g.sites.iter().filter(|s| letters_of(s.1).0 != letters_of(s.1).1).count();
            kept[i].insert(chrom.clone(), json!({"read": read, "kept": g.sites.len(), "copies_differ": one}));
            writeln!(
                log,
                "{} {who} {chrom}: {} of {} letters read, {} kept",
                clock(),
                thousands(read),
                thousands(u64::from(g.length)),
                thousands(g.sites.len() as u64)
            )?;
        }
        for (k, &(x, y)) in PAIRS.iter().enumerate() {
            let w = windows(&genomes[x], &genomes[y], &ref38);
            win[k].insert(chrom.clone(), json!(w));
        }
        // every protein-coding gene with itself
        let genes_file = paths.human.join("genes").join(format!("{chrom}.json"));
        let genes: Value =
            serde_json::from_slice(&fs::read(&genes_file).map_err(|e| io::Error::new(e.kind(), format!("{}: {e}", genes_file.display())))?)
                .map_err(|e| invalid(format!("{}: {e}", genes_file.display())))?;
        for gene in genes.as_array().map_or(&[][..], Vec::as_slice) {
            let Some(tx) = gene.get("tx") else { continue };
            let cds: Vec<(u32, u32)> = tx.get("cds").and_then(Value::as_array).map_or(Vec::new(), |a| a.iter().filter_map(span).collect());
            if cds.is_empty() {
                continue;
            }
            let table = tx.get("tt").and_then(Value::as_u64).unwrap_or(1) as u32;
            let minus = gene.get("st").and_then(Value::as_i64).unwrap_or(1) < 0;
            let ps: Vec<String> = genomes.iter().map(|g| protein(g, &ref38, &cds, minus, table)).collect();
            for (i, p) in ps.iter().enumerate() {
                proteins[i] += u64::from(p.bytes().any(|b| b != b'X'));
            }
            let (name, s, e) = (gene["n"].clone(), gene["s"].clone(), gene["e"].clone());
            for (k, &(x, y)) in PAIRS.iter().enumerate() {
                let (n, same) = alike(&ps[x], &ps[y]);
                if n > 0 {
                    let identity = (100 * same + n / 2) / n;
                    matches[k].push(json!([name, chrom, s, e, name, chrom, s, e, identity, n]));
                }
            }
        }
    }
    fs::create_dir_all(&paths.out)?;
    fs::create_dir_all(&paths.compare)?;
    let mut pairs = Map::new();
    for (k, &(x, y)) in PAIRS.iter().enumerate() {
        let (a, b) = (SLUGS[x], SLUGS[y]);
        pairs.insert(format!("{a}__{b}"), Value::Object(std::mem::take(&mut win[k])));
        let file = json!({"a": a, "b": b, "proteins": {a: proteins[x], b: proteins[y]}, "matches": std::mem::take(&mut matches[k])});
        fs::write(paths.compare.join(format!("{a}__{b}.json")), serde_json::to_vec(&file).map_err(io::Error::other)?)?;
    }
    fs::write(paths.out.join("windows.json"), serde_json::to_vec(&json!({"window": WINDOW, "pairs": pairs})).map_err(io::Error::other)?)?;
    let individuals: Vec<Value> =
        WHO.iter().zip(kept).map(|((who, slug), chroms)| json!({"id": who, "slug": slug, "chromosomes": chroms})).collect();
    let index = json!({
        "reference": "GRCh38",
        "lifted_from": "hg19/GRCh37",
        "block": BLOCK,
        "window": WINDOW,
        "chromosomes": o.chroms,
        "individuals": individuals,
        "provenance": provenance::record("evo build archaic-letters", &inputs, data)?,
    });
    fs::write(paths.out.join("index.json"), serde_json::to_vec_pretty(&index).map_err(io::Error::other)?)?;
    writeln!(log, "{} done: {}", clock(), paths.out.display())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn copies_letters_and_complements() {
        assert_eq!(copies(b'G', b'A'), Some(2));
        assert_eq!(copies(b'a', b'g'), Some(2), "either order, either case");
        assert_eq!(copies(b'T', b'T'), Some(15));
        assert_eq!(copies(b'N', b'A'), None);
        assert_eq!(letters_of(2), (b'A', b'G'));
        assert_eq!(letters_of(15), (b'T', b'T'));
        assert_eq!(complement(b'G'), b'C');
        assert_eq!(complement(b'N'), b'N');
    }

    #[test]
    fn read_letters_gaps_and_the_file_round_trip() {
        let mut c = Chrom::new(BLOCK + 300);
        for p in (10..200).chain(BLOCK - 5..BLOCK + 20) {
            c.set_read(p);
        }
        c.sites = vec![(150, 2), (12, 15), (12, 0), (BLOCK + 3, 5)];
        c.finish();
        assert_eq!(c.sites, vec![(12, 15), (150, 2), (BLOCK + 3, 5)], "in order; a repeated place keeps the first");
        assert!(c.is_read(10) && !c.is_read(9) && !c.is_read(BLOCK + 300));
        assert_eq!(c.gaps(0, 300), vec![(0, 10), (200, 300)]);
        assert_eq!(c.gaps(10, 200), vec![]);
        assert_eq!(c.count_read(0, BLOCK + 300), 190 + 25);
        let back = Chrom::from_bytes(&c.bytes()).unwrap();
        assert_eq!(back.length, c.length);
        assert_eq!(back.sites, c.sites);
        assert_eq!(back.gaps(0, back.length), c.gaps(0, c.length), "gaps that cross a block edge come back joined");
        let mut bad = c.bytes();
        bad[0] = b'X';
        assert!(Chrom::from_bytes(&bad).is_err());
        assert!(Chrom::from_bytes(&c.bytes()[..30]).is_err());
        let mut head = c.bytes();
        head[16] = 9;
        assert!(Chrom::from_bytes(&head).is_err());
    }

    #[test]
    fn windows_and_proteins() {
        let ref38 = b"ATGAAATAA".repeat(2);
        let human = reference_genome(&ref38);
        let mut x = Chrom::new(18);
        let mut y = Chrom::new(18);
        for p in 0..18 {
            x.set_read(p);
            if p != 4 {
                y.set_read(p);
            }
        }
        x.sites = vec![(3, copies(b'G', b'G').unwrap()), (4, copies(b'C', b'C').unwrap())]; // AAA -> GCA: K -> A
        y.sites = vec![(3, copies(b'A', b'G').unwrap()), (12, copies(b'G', b'G').unwrap())];
        assert_eq!(windows(&human, &x, &ref38), vec![[18, 2]]);
        assert_eq!(windows(&x, &y, &ref38), vec![[17, 2]], "4 is not read by y; 3 differs (GG, AG), 12 too");
        let cds = [(0, 9)];
        assert_eq!(protein(&human, &ref38, &cds, false, 1), "MK*");
        assert_eq!(protein(&x, &ref38, &cds, false, 1), "MA*");
        assert_eq!(protein(&y, &ref38, &cds, false, 1), "MX*", "two different copies read as X");
        assert_eq!(protein(&human, &ref38, &[(9, 18)], true, 1), "LFH", "the other strand");
        assert_eq!(alike("MK*", "MA*"), (3, 2));
        assert_eq!(alike("MK*", "MX*"), (2, 2));
    }
}
