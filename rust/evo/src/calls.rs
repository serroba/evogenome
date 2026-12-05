//! A compact copy of one archaic genome, read once from its VCF, so that later comparisons need not stream the
//! whole VCF (about 50 GB per genome) again.
//!
//! `reference`: splits the GRCh37 FASTA (text on standard input) into OUTDIR/<chrom>.bin, one upper-case letter
//!              per position (byte i is position i + 1), for chromosomes 1-22, X, Y and MT.
//! `compact`:   reads a single-sample VCF on standard input (the MPI-EVA files: one row per called letter) and
//!              writes OUTDIR/<chrom>.calls, checking every single-letter reference against REFDIR/<chrom>.bin.
//!              For each chromosome it prints what it kept.
//!
//! A .calls file is `EVOCALL1`, one byte with the length of the chromosome's name, the name, then records in
//! order of position, starting at position 1:
//!   kind 0 (no confident call), 1 (both copies carry the reference letter), 4 (a confident call that is not
//!   one single-letter change: an indel, an unusual genotype, or a reference letter that does not match):
//!     one byte holding the kind, then the number of positions as an unsigned LEB128 number;
//!   kind 2 (one copy carries the other letter) and 3 (both copies do), for one position:
//!     one byte, kind | letter << 3, with letter 0-3 for A, C, G, T: the other letter.
//! "Confident" is the same test as everywhere else: genotype quality MIN_GQ or more. Only the first row of a
//! position is kept. Reading one back gives the same rows the VCF gives, for every confident position.

use std::collections::{HashMap, HashSet};
use std::fs;
use std::io::{self, BufReader, BufWriter, Read, Write};
use std::path::{Path, PathBuf};
use std::rc::Rc;

use crate::vcf::{self, Row, Source, MAX_POS, MIN_GQ};

const MAGIC: &[u8; 8] = b"EVOCALL1";
const GAP: u8 = 0;
const SAME: u8 = 1;
const ONE: u8 = 2;
const BOTH: u8 = 3;
const OTHER: u8 = 4;
const LETTERS: [u8; 4] = *b"ACGT";
/// The genotype quality given to every confident row read back.
const READ_GQ: f64 = 99.0;
const KEEP: [&str; 25] = [
    "1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15", "16", "17", "18", "19", "20", "21", "22", "X", "Y",
    "MT",
];

fn invalid(msg: impl Into<String>) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, msg.into())
}

fn write_part(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let part = path.with_extension("part");
    fs::write(&part, bytes)?;
    fs::rename(&part, path)
}

// ---------- the reference letters ----------

pub fn reference(input: impl Read, outdir: &Path) -> io::Result<()> {
    fs::create_dir_all(outdir)?;
    let mut r = BufReader::with_capacity(1 << 20, input);
    let (mut line, mut name, mut letters) = (Vec::new(), None::<String>, Vec::<u8>::new());
    let flush = |name: &mut Option<String>, letters: &mut Vec<u8>| -> io::Result<()> {
        if let Some(n) = name.take().filter(|n| KEEP.contains(&n.as_str())) {
            write_part(&outdir.join(format!("{n}.bin")), letters)?;
        }
        letters.clear();
        Ok(())
    };
    while vcf::next_line(&mut r, &mut line)? {
        if let Some(head) = line.strip_prefix(b">") {
            flush(&mut name, &mut letters)?;
            let first = head.split(|c| c.is_ascii_whitespace()).next().unwrap_or_default();
            name = Some(String::from_utf8_lossy(first).into_owned());
        } else if name.is_some() {
            letters.extend(line.iter().map(u8::to_ascii_uppercase));
        }
    }
    flush(&mut name, &mut letters)
}

// ---------- writing a compact copy ----------

fn code(letter: u8) -> Option<u8> {
    LETTERS.iter().position(|&c| c == letter).map(|i| i as u8)
}

/// What one counted row of the VCF becomes.
#[derive(Default)]
pub(crate) struct Tally {
    rows: u64,
    low: u64,
    same: u64,
    one: u64,
    both: u64,
    other: u64,
    mismatched: u64,
    twice: u64,
}

/// The kind of one row and, for kinds 2 and 3, its other letter.
fn kind_of(r: &Row, reference: u8, t: &mut Tally) -> (u8, u8) {
    if r.gq < MIN_GQ {
        t.low += 1;
        return (GAP, 0);
    }
    if r.single && r.reference != reference {
        t.mismatched += 1;
        t.other += 1;
        return (OTHER, 0);
    }
    let alt = code(r.alt);
    let k = match (r.single, r.g1, r.g2, alt) {
        (true, b'0', b'0', _) => (SAME, 0),
        (true, b'0', b'1', Some(l)) | (true, b'1', b'0', Some(l)) => (ONE, l),
        (true, b'1', b'1', Some(l)) => (BOTH, l),
        _ => (OTHER, 0),
    };
    match k.0 {
        SAME => t.same += 1,
        ONE => t.one += 1,
        BOTH => t.both += 1,
        _ => t.other += 1,
    }
    k
}

/// One chromosome being written.
struct Out {
    chrom: String,
    path: PathBuf,
    w: BufWriter<fs::File>,
    reference: Vec<u8>,
    next: u64,
    run: (u8, u64),
    tally: Tally,
}

impl Out {
    fn open(chrom: &str, refdir: &Path, outdir: &Path) -> io::Result<Out> {
        let reference = fs::read(refdir.join(format!("{chrom}.bin")))
            .map_err(|e| io::Error::new(e.kind(), format!("no reference letters for chromosome {chrom} in {}: {e}", refdir.display())))?;
        let path = outdir.join(format!("{chrom}.calls"));
        let mut w = BufWriter::with_capacity(1 << 20, fs::File::create(path.with_extension("part"))?);
        w.write_all(MAGIC)?;
        w.write_all(&[chrom.len() as u8])?;
        w.write_all(chrom.as_bytes())?;
        Ok(Out { chrom: chrom.into(), path, w, reference, next: 1, run: (GAP, 0), tally: Tally::default() })
    }

    fn flush_run(&mut self) -> io::Result<()> {
        let (kind, mut n) = self.run;
        if n == 0 {
            return Ok(());
        }
        self.w.write_all(&[kind])?;
        loop {
            let b = (n & 0x7f) as u8;
            n >>= 7;
            if n == 0 {
                self.w.write_all(&[b])?;
                break;
            }
            self.w.write_all(&[b | 0x80])?;
        }
        self.run = (GAP, 0);
        Ok(())
    }

    fn put(&mut self, kind: u8, letter: u8, n: u64) -> io::Result<()> {
        if kind == ONE || kind == BOTH {
            self.flush_run()?;
            return self.w.write_all(&[kind | letter << 3]);
        }
        if self.run.1 > 0 && self.run.0 != kind {
            self.flush_run()?;
        }
        self.run = (kind, self.run.1 + n);
        Ok(())
    }

    fn row(&mut self, r: &Row) -> io::Result<()> {
        self.tally.rows += 1;
        if r.pos < self.next {
            if r.pos + 1 == self.next {
                self.tally.twice += 1;
                return Ok(());
            }
            return Err(invalid(format!("chromosome {}: position {} comes after {}", self.chrom, r.pos, self.next - 1)));
        }
        if r.pos > self.next {
            self.put(GAP, 0, r.pos - self.next)?;
        }
        let reference = self.reference.get((r.pos - 1) as usize).copied().unwrap_or(b'N');
        let (kind, letter) = kind_of(r, reference, &mut self.tally);
        self.put(kind, letter, 1)?;
        self.next = r.pos + 1;
        Ok(())
    }

    fn close(mut self, report: &mut impl Write) -> io::Result<()> {
        if self.run.0 != GAP {
            self.flush_run()?;
        }
        self.w.flush()?;
        drop(self.w);
        fs::rename(self.path.with_extension("part"), &self.path)?;
        let t = &self.tally;
        writeln!(
            report,
            "{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}",
            self.chrom, t.rows, t.low, t.same, t.one, t.both, t.other, t.mismatched, t.twice
        )
    }
}

/// The header of what `compact` prints, one line per chromosome after it.
pub const COMPACT_HEADER: &str = "chrom\trows\tnot_confident\tsame\tone_copy\tboth_copies\tother\treference_mismatch\tsecond_row";

pub fn compact(input: impl Read, refdir: &Path, outdir: &Path, report: &mut impl Write) -> io::Result<()> {
    fs::create_dir_all(outdir)?;
    writeln!(report, "{COMPACT_HEADER}")?;
    let mut rows = vcf::VcfRows::new(vcf::Input::from_read(input));
    let (mut out, mut seen): (Option<Out>, HashSet<String>) = (None, HashSet::new());
    while let Some(r) = rows.next_row()? {
        if r.pos == 0 || r.pos >= MAX_POS {
            continue;
        }
        if out.as_ref().is_none_or(|o| o.chrom.as_bytes() != rows.chrom()) {
            if let Some(done) = out.take() {
                done.close(report)?;
            }
            let chrom = String::from_utf8_lossy(rows.chrom()).into_owned();
            if chrom.is_empty() || chrom.len() > 255 || chrom.contains(['/', '\\']) {
                return Err(invalid(format!("a chromosome name that cannot be a file name: {chrom:?}")));
            }
            if !seen.insert(chrom.clone()) {
                return Err(invalid(format!("chromosome {chrom} appears twice: the VCF must be grouped by chromosome")));
            }
            out = Some(Out::open(&chrom, refdir, outdir)?);
        }
        out.as_mut().expect("opened above").row(&r)?;
    }
    if let Some(done) = out {
        done.close(report)?;
    }
    Ok(())
}

// ---------- reading one back ----------

/// Reference letters, loaded once per chromosome and shared by every genome read against them.
pub struct References {
    dir: PathBuf,
    loaded: HashMap<String, Rc<Vec<u8>>>,
}

impl References {
    pub fn new(dir: &Path) -> References {
        References { dir: dir.into(), loaded: HashMap::new() }
    }

    fn get(&mut self, chrom: &str) -> io::Result<Rc<Vec<u8>>> {
        if let Some(r) = self.loaded.get(chrom) {
            return Ok(r.clone());
        }
        let path = self.dir.join(format!("{chrom}.bin"));
        let letters = Rc::new(fs::read(&path).map_err(|e| io::Error::new(e.kind(), format!("{}: {e}", path.display())))?);
        self.loaded.insert(chrom.into(), letters.clone());
        Ok(letters)
    }
}

/// What a run of confident positions holds (see `Calls::next_run`).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Held {
    /// both copies carry the reference letter
    Same,
    /// one copy carries this other letter (a single position)
    One(u8),
    /// both copies carry this other letter (a single position)
    Both(u8),
    /// a confident call that is not one single-letter change
    Other,
}

/// A run of positions [start, start + len), 1-based, all holding the same kind of call.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Run {
    pub start: u64,
    pub len: u64,
    pub held: Held,
}

/// The confident rows of one compact copy, as the VCF would give them.
pub struct Calls {
    data: Vec<u8>,
    i: usize,
    pos: u64,
    kind: u8,
    letter: u8,
    left: u64,
    chrom: Vec<u8>,
    reference: Rc<Vec<u8>>,
    path: String,
}

impl Calls {
    pub fn open(path: &str, refs: &mut References) -> io::Result<Calls> {
        let data = fs::read(path).map_err(|e| io::Error::new(e.kind(), format!("{path}: {e}")))?;
        let bad = || invalid(format!("{path} is not a compact copy of a genome"));
        if data.len() < MAGIC.len() + 1 || &data[..MAGIC.len()] != MAGIC {
            return Err(bad());
        }
        let n = data[MAGIC.len()] as usize;
        let start = MAGIC.len() + 1;
        let chrom = data.get(start..start + n).ok_or_else(bad)?.to_vec();
        let reference = refs.get(&String::from_utf8_lossy(&chrom))?;
        Ok(Calls { data, i: start + n, pos: 1, kind: GAP, letter: 0, left: 0, chrom, reference, path: path.into() })
    }

    fn bad(&self, what: &str, at: usize) -> io::Error {
        invalid(format!("{}: {what} at byte {at}", self.path))
    }

    /// The reference letters this copy was made against (byte i is position i + 1).
    pub fn reference_letters(&self) -> Rc<Vec<u8>> {
        self.reference.clone()
    }

    /// The next record as a whole run, skipping stretches with no confident call: positions [start, start + len)
    /// (1-based), and what they hold. Use either this or the rows of `Source`, not both.
    pub fn next_run(&mut self) -> io::Result<Option<Run>> {
        loop {
            if !self.record()? {
                return Ok(None);
            }
            let start = self.pos;
            self.pos += self.left;
            let len = std::mem::take(&mut self.left);
            let held = match self.kind {
                SAME => Held::Same,
                ONE => Held::One(self.letter),
                BOTH => Held::Both(self.letter),
                OTHER => Held::Other,
                _ => continue,
            };
            return Ok(Some(Run { start, len, held }));
        }
    }

    fn record(&mut self) -> io::Result<bool> {
        let Some(&b) = self.data.get(self.i) else { return Ok(false) };
        let at = self.i;
        self.i += 1;
        self.kind = b & 7;
        match self.kind {
            ONE | BOTH => {
                if b >> 5 != 0 {
                    return Err(self.bad("a bad letter", at));
                }
                self.letter = LETTERS[(b >> 3) as usize];
                self.left = 1;
            }
            GAP | SAME | OTHER => {
                if b >> 3 != 0 {
                    return Err(self.bad("a bad record", at));
                }
                let (mut n, mut shift) = (0u64, 0);
                loop {
                    let Some(&c) = self.data.get(self.i) else { return Err(self.bad("a record cut short", at)) };
                    self.i += 1;
                    if shift > 56 {
                        return Err(self.bad("a run too long", at));
                    }
                    n |= u64::from(c & 0x7f) << shift;
                    shift += 7;
                    if c & 0x80 == 0 {
                        break;
                    }
                }
                if n == 0 {
                    return Err(self.bad("an empty run", at));
                }
                self.left = n;
            }
            _ => return Err(self.bad("an unknown kind", at)),
        }
        Ok(true)
    }
}

impl Source for Calls {
    fn next_row(&mut self) -> io::Result<Option<Row>> {
        loop {
            if self.left == 0 && !self.record()? {
                return Ok(None);
            }
            if self.kind == GAP {
                self.pos += self.left;
                self.left = 0;
                continue;
            }
            let pos = self.pos;
            self.pos += 1;
            self.left -= 1;
            let reference = self.reference.get((pos - 1) as usize).copied().unwrap_or(b'N');
            let (alt, g1, g2, single) = match self.kind {
                SAME => (b'.', b'0', b'0', true),
                ONE => (self.letter, b'0', b'1', true),
                BOTH => (self.letter, b'1', b'1', true),
                _ => (b'.', b'.', b'.', false),
            };
            return Ok(Some(Row { pos, reference, alt, single, gq: READ_GQ, g1, g2 }));
        }
    }

    fn chrom(&self) -> &[u8] {
        &self.chrom
    }

    fn finish(self: Box<Self>) -> io::Result<()> {
        Ok(())
    }
}

/// A genome to read: its compact copy (a name ending in .calls, read against `refs`) or its VCF.
pub(crate) fn open(path: &str, refs: Option<&mut References>) -> io::Result<Box<dyn Source>> {
    if path.ends_with(".calls") {
        let refs = refs.ok_or_else(|| invalid(format!("{path}: a compact copy needs --reference DIR")))?;
        return Ok(Box::new(Calls::open(path, refs)?));
    }
    Ok(Box::new(vcf::VcfRows::new(vcf::Input::open(path)?)))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn tmp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("evo-calls-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    const HEAD: &str = "##fileformat=VCFv4.1\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tX\n";

    fn row(chrom: &str, pos: u64, r: &str, a: &str, gt: &str, gq: u32) -> String {
        format!("{chrom}\t{pos}\t.\t{r}\t{a}\t.\t.\t.\tGT:GQ\t{gt}:{gq}\n")
    }

    /// Every confident row of a source, as text.
    fn rows_of(mut s: Box<dyn Source>) -> Vec<String> {
        let mut out = Vec::new();
        while let Some(r) = s.next_row().unwrap() {
            if r.gq >= MIN_GQ {
                let c = String::from_utf8_lossy(s.chrom()).into_owned();
                out.push(format!(
                    "{c}:{} {} {} {}{}{}",
                    r.pos,
                    r.reference as char,
                    if r.single { r.alt as char } else { '-' },
                    r.single,
                    r.g1 as char,
                    r.g2 as char
                ));
            }
        }
        s.finish().unwrap();
        out
    }

    #[test]
    fn reference_keeps_the_main_chromosomes_in_upper_case() {
        let d = tmp("ref");
        reference(">1 dna:chromosome\nacgtN\nAC\n>GL000192.1\nAAAA\n>X\nTT\n".as_bytes(), &d).unwrap();
        assert_eq!(fs::read(d.join("1.bin")).unwrap(), b"ACGTNAC");
        assert_eq!(fs::read(d.join("X.bin")).unwrap(), b"TT");
        assert!(!d.join("GL000192.1.bin").exists());
        reference("no header\n".as_bytes(), &d).unwrap();
        fs::remove_dir_all(d).unwrap();
    }

    #[test]
    fn a_compact_copy_gives_back_the_confident_rows() {
        let d = tmp("round");
        let refs = d.join("ref");
        fs::create_dir_all(&refs).unwrap();
        fs::write(refs.join("21.bin"), b"ACGT".repeat(40)).unwrap();
        fs::write(refs.join("22.bin"), b"GG").unwrap();
        let body = [
            row("21", 1, "A", ".", "0/0", 60),
            row("21", 2, "C", ".", "0/0", 60),
            row("21", 3, "G", "A", "0/1", 40),
            row("21", 3, "G", "GA", "1/1", 40), // a second row for 3: left out
            row("21", 4, "T", "C", "1/1", 99),
            row("21", 5, "A", ".", "0/0", 10), // not confident
            row("21", 6, "C", ".", "0/0", 50),
            row("21", 7, "GA", "G", "1/1", 50), // an indel: confident, not one letter
            row("21", 8, "T", "G", "1/0", 50),
            row("21", 9, "C", "A", "1/1", 50),  // the reference says A here: kept as "other"
            row("21", 10, "C", "N", "0/1", 50), // not a letter
            row("21", 11, "G", "T", "./.", 50),
            row("21", 140, "T", ".", "0/0", 50), // after a long gap
            row("21", 300_000_000, "T", ".", "0/0", 50),
            row("22", 2, "G", ".", "0/0", 50),
        ]
        .concat();
        let out = d.join("calls");
        let mut report = Vec::new();
        compact(format!("{HEAD}{body}").as_bytes(), &refs, &out, &mut report).unwrap();
        let report = String::from_utf8(report).unwrap();
        assert_eq!(report, format!("{COMPACT_HEADER}\n21\t13\t1\t4\t2\t1\t4\t1\t1\n22\t1\t0\t1\t0\t0\t0\t0\t0\n"));
        let mut r = References::new(&refs);
        let got = rows_of(open(out.join("21.calls").to_str().unwrap(), Some(&mut r)).unwrap());
        assert_eq!(
            got,
            [
                "21:1 A . true00",
                "21:2 C . true00",
                "21:3 G A true01",
                "21:4 T C true11",
                "21:6 C . true00",
                "21:7 G - false..",
                "21:8 T G true01",
                "21:9 A - false..",
                "21:10 C - false..",
                "21:11 G - false..",
                "21:140 T . true00",
            ]
        );
        assert_eq!(rows_of(Box::new(Calls::open(out.join("22.calls").to_str().unwrap(), &mut r).unwrap())), ["22:2 G . true00"]);
        assert_eq!(fs::read(out.join("22.calls")).unwrap(), b"EVOCALL1\x0222\x00\x01\x01\x01");
        fs::remove_dir_all(d).unwrap();
    }

    #[test]
    fn counts_from_a_compact_copy_match_the_vcf() {
        let d = tmp("same");
        let refs = d.join("ref");
        fs::create_dir_all(&refs).unwrap();
        let letters: Vec<u8> = (0..3000).map(|i| b"ACGT"[i % 4]).collect();
        fs::write(refs.join("21.bin"), &letters).unwrap();
        let vcf = |seed: u64| -> String {
            let mut body = String::from(HEAD);
            for p in 1..3000u64 {
                let h = (p * 2654435761 + seed * 40503) % 97;
                if h < 7 {
                    continue;
                }
                let r = letters[(p - 1) as usize] as char;
                let (alt, gt) = match h % 11 {
                    0 => ("T", "0/1"),
                    1 => ("G", "1/1"),
                    2 => ("CA", "1/1"),
                    _ => (".", "0/0"),
                };
                let alt = if alt.len() == 1 && alt.starts_with(r) { "C" } else { alt };
                body.push_str(&row("21", p, &r.to_string(), alt, gt, if h.is_multiple_of(13) { 20 } else { 50 }));
            }
            body
        };
        let (a, b) = (vcf(1), vcf(2));
        for (name, text) in [("a", &a), ("b", &b)] {
            compact(text.as_bytes(), &refs, &d.join(name), &mut Vec::new()).unwrap();
        }
        let mut refs = References::new(&refs);
        let calls = |name: &str, refs: &mut References| open(d.join(name).join("21.calls").to_str().unwrap(), Some(refs)).unwrap();
        let from_vcf = |text: &String| -> Box<dyn Source> {
            Box::new(vcf::VcfRows::new(vcf::Input::from_read(io::Cursor::new(text.clone().into_bytes()))))
        };
        let (mut x, mut y) = (Vec::new(), Vec::new());
        vcf::count(&mut *from_vcf(&a), 100, &mut x).unwrap();
        vcf::count(&mut *calls("a", &mut refs), 100, &mut y).unwrap();
        assert_eq!(String::from_utf8(x).unwrap(), String::from_utf8(y).unwrap());
        let (mut x, mut y) = (Vec::new(), Vec::new());
        vcf::pair(from_vcf(&a), from_vcf(&b), 100, &mut x).unwrap();
        vcf::pair(calls("a", &mut refs), calls("b", &mut refs), 100, &mut y).unwrap();
        assert!(!x.is_empty());
        assert_eq!(String::from_utf8(x).unwrap(), String::from_utf8(y).unwrap());
        fs::remove_dir_all(d).unwrap();
    }

    #[test]
    fn bad_inputs_are_reported() {
        let d = tmp("bad");
        let refs = d.join("ref");
        fs::create_dir_all(&refs).unwrap();
        fs::write(refs.join("21.bin"), b"AAAAAAAAAA").unwrap();
        let go =
            |body: String| compact(format!("{HEAD}{body}").as_bytes(), &refs, &d.join("out"), &mut Vec::new()).unwrap_err().to_string();
        assert!(go(row("9", 1, "A", ".", "0/0", 50)).contains("no reference letters for chromosome 9"));
        assert!(go([row("21", 5, "A", ".", "0/0", 50), row("21", 2, "A", ".", "0/0", 50)].concat()).contains("position 2 comes after 5"));
        let twice = [row("21", 1, "A", ".", "0/0", 50), row("22", 1, "A", ".", "0/0", 50), row("21", 3, "A", ".", "0/0", 50)].concat();
        fs::write(refs.join("22.bin"), b"A").unwrap();
        assert!(go(twice).contains("appears twice"));
        assert!(go(row("a/b", 1, "A", ".", "0/0", 50)).contains("cannot be a file name"));

        let mut r = References::new(&refs);
        let f = d.join("x.calls");
        let read_all = |bytes: &[u8], r: &mut References| -> io::Result<usize> {
            fs::write(&f, bytes).unwrap();
            let mut c = Calls::open(f.to_str().unwrap(), r)?;
            let mut n = 0;
            while c.next_row()?.is_some() {
                n += 1;
            }
            Ok(n)
        };
        for (bytes, why) in [
            (&b"NOTCALLS"[..], "not a compact copy"),
            (b"EVOCALL1\x0521", "not a compact copy"),
            (b"EVOCALL1\x0221\x01", "cut short"),
            (b"EVOCALL1\x0221\x01\x00", "an empty run"),
            (b"EVOCALL1\x0221\x07", "an unknown kind"),
            (b"EVOCALL1\x0221\x42", "a bad letter"),
            (b"EVOCALL1\x0221\x09\x01", "a bad record"),
            (b"EVOCALL1\x0221\x01\xff\xff\xff\xff\xff\xff\xff\xff\xff\x01", "too long"),
        ] {
            let e = read_all(bytes, &mut r).unwrap_err().to_string();
            assert!(e.contains(why), "{why}: {e}");
        }
        assert_eq!(read_all(b"EVOCALL1\x0221\x00\x03\x1a\x04\x02", &mut r).unwrap(), 3, "a gap, one letter, two others");
        assert!(read_all(b"EVOCALL1\x0299", &mut r).unwrap_err().to_string().contains("99.bin"));
        assert!(Calls::open("/nonexistent/x.calls", &mut r).is_err());
        assert!(open("x.calls", None).err().is_some_and(|e| e.to_string().contains("needs --reference")));
        fs::remove_dir_all(d).unwrap();
    }
}
