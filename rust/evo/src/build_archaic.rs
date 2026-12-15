//! An archaic human's differences from the human reference, gene by gene: `evo build archaic [WHO]`.
//!
//! The Max Planck (MPI-EVA) archaic genomes are genotype calls against the OLD human reference hg19/GRCh37, while
//! the explorer uses GRCh38. This step bridges the two for a short list of genes without a liftover tool:
//!
//!   1. it reads the genotype calls around the gene's approximate hg19 position (the VCF has a row for every called
//!      site, including the hg19 letter itself), through the file's tabix index;
//!   2. it finds the exact hg19 <-> GRCh38 shift by locating short stretches of the GRCh38 gene inside the hg19
//!      letters recovered from the VCF;
//!   3. it keeps a difference only where hg19 and GRCh38 agree on the reference letter, and reports how much of the
//!      gene had a confident call at all.
//!
//! A gene is rejected if the shift cannot be established or the two references disagree at more than 0.5% of the
//! compared positions.
//!
//! Input:  <data>/raw/mpi-eva/VCF/<WHO>/chr<C>_mq25_mapab100.vcf.gz (+ .tbi), <data>/build/v0/human/{genes,seq}
//! Output: <data>/build/v0/archaic/<WHO>/<GENE>.json and index.json

use crate::gzip::{gunzip, gunzip_member};
use crate::{letters, provenance};
use serde_json::{json, Value};
use std::collections::{BTreeSet, HashMap};
use std::fs::{self, File};
use std::io::{self, Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};

/// Calls below this genotype quality are treated as "no confident call".
const MIN_GQ: f64 = 30.0;
/// How far around the approximate hg19 position to search.
const PAD: i64 = 100_000;
/// The length of the GRCh38 stretches looked for in hg19.
const PROBE: usize = 40;

/// A gene to build: its symbol, and its approximate hg19 place (chromosome, start, end). The place only needs to be
/// within PAD of the truth: the exact shift is computed and checked.
#[derive(Clone, Debug, PartialEq)]
pub struct Gene {
    pub sym: String,
    pub chrom: String,
    pub start: i64,
    pub end: i64,
}

const GENES: [(&str, &str, i64, i64); 9] = [
    ("HBB", "11", 5_246_696, 5_248_301),
    ("INS", "11", 2_181_009, 2_182_439),
    ("MC1R", "16", 89_984_287, 89_987_385),
    ("TP53", "17", 7_571_720, 7_590_868),
    ("ABO", "9", 136_130_563, 136_150_630),
    ("APOE", "19", 45_409_039, 45_412_650),
    ("SLC24A5", "15", 48_413_169, 48_434_589),
    ("FOXP2", "7", 113_726_365, 114_333_827),
    ("CYCS", "7", 25_158_270, 25_164_980),
];

/// The genes built when no list is given.
pub fn default_genes() -> Vec<Gene> {
    GENES.iter().map(|&(s, c, a, b)| Gene { sym: s.into(), chrom: c.into(), start: a, end: b }).collect()
}

/// A gene list from a JSON file: `[["HBB", "11", 5246696, 5248301], ...]`, built in that order.
pub fn read_genes(path: &Path) -> io::Result<Vec<Gene>> {
    let bad =
        || io::Error::new(io::ErrorKind::InvalidData, format!("{}: expected [[symbol, chromosome, start, end], ...]", path.display()));
    let v: Value = serde_json::from_str(&fs::read_to_string(path)?).map_err(|_| bad())?;
    v.as_array()
        .ok_or_else(bad)?
        .iter()
        .map(|g| match g.as_array().map(Vec::as_slice) {
            Some([s, c, a, b]) => Ok(Gene {
                sym: s.as_str().ok_or_else(bad)?.into(),
                chrom: c.as_str().ok_or_else(bad)?.into(),
                start: a.as_i64().ok_or_else(bad)?,
                end: b.as_i64().ok_or_else(bad)?,
            }),
            _ => Err(bad()),
        })
        .collect()
}

/// The archaic individuals: id, label, note, citation.
const INDIVIDUALS: [(&str, &str, &str, &str); 3] = [
    (
        "Altai",
        "Altai Neandertal",
        "A Neandertal woman from Denisova Cave, Siberia, who lived roughly 120,000 years ago.",
        "Prüfer et al. 2014, Nature 505:43; genotypes re-called with snpAD in Prüfer et al. 2017, Science 358:655",
    ),
    (
        "Denisova",
        "Denisovan",
        "A Denisovan girl known from a finger bone found in Denisova Cave, Siberia.",
        "Meyer et al. 2012, Science 338:222; genotypes re-called with snpAD in Prüfer et al. 2017, Science 358:655",
    ),
    (
        "Vindija33.19",
        "Vindija Neandertal",
        "A Neandertal woman from Vindija Cave, Croatia, about 50,000 years old.",
        "Prüfer et al. 2017, Science 358:655",
    ),
];

fn bad(msg: impl Into<String>) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, msg.into())
}

fn le_i32(d: &[u8], at: usize) -> io::Result<i32> {
    Ok(i32::from_le_bytes(d.get(at..at + 4).ok_or_else(|| bad("tabix index ends early"))?.try_into().unwrap()))
}

fn count(d: &[u8], at: usize) -> io::Result<usize> {
    usize::try_from(le_i32(d, at)?).map_err(|_| bad("tabix index has a negative count"))
}

/// The virtual file offset of the first record at or after `pos`, from the tabix index's 16 kb linear index.
fn tabix_start(tbi: &Path, pos: i64) -> io::Result<Option<u64>> {
    let d = gunzip(&fs::read(tbi)?).map_err(|e| bad(format!("{}: {e}", tbi.display())))?;
    if d.get(..4) != Some(b"TBI\x01") {
        return Err(bad(format!("{}: not a tabix index", tbi.display())));
    }
    if le_i32(&d, 4)? != 1 {
        return Err(bad(format!("{}: expected one chromosome per VCF", tbi.display())));
    }
    let mut o = 36 + count(&d, 32)?;
    let n_bin = count(&d, o)?;
    o += 4;
    for _ in 0..n_bin {
        o += 8 + 16 * count(&d, o + 4)?; // the bin number, its chunk count, and its chunks
    }
    let n_intv = count(&d, o)?;
    o += 4;
    let offs = d.get(o..o + 8 * n_intv).ok_or_else(|| bad("tabix index ends early"))?;
    let off = |i: usize| u64::from_le_bytes(offs[8 * i..8 * i + 8].try_into().unwrap());
    if n_intv == 0 {
        return Ok(None);
    }
    let first = ((pos.max(0) >> 14) as usize).min(n_intv - 1);
    Ok((first..n_intv).map(off).find(|&v| v != 0))
}

/// Calls `row(pos, fields)` for each VCF data row with start < POS <= end (1-based POS), in file order.
pub(crate) fn vcf_region(vcf: &Path, start: i64, end: i64, mut row: impl FnMut(i64, &[&[u8]]) -> io::Result<()>) -> io::Result<()> {
    let mut tbi = vcf.as_os_str().to_owned();
    tbi.push(".tbi");
    let Some(voff) = tabix_start(Path::new(&tbi), start)? else { return Ok(()) };
    let mut f = File::open(vcf)?;
    f.seek(SeekFrom::Start(voff >> 16))?;
    let (mut skip, mut tail) = ((voff & 0xffff) as usize, Vec::new());
    let mut block = Vec::new();
    loop {
        let mut head = [0u8; 18];
        match f.read_exact(&mut head) {
            Err(e) if e.kind() == io::ErrorKind::UnexpectedEof => return Ok(()),
            r => r?,
        }
        let size = u16::from_le_bytes([head[16], head[17]]) as usize + 1;
        block.clear();
        block.extend_from_slice(&head);
        block.resize(size.max(18), 0);
        f.read_exact(&mut block[18..])?;
        let (data, _) = gunzip_member(&block).map_err(|e| bad(format!("{}: {e}", vcf.display())))?;
        tail.extend_from_slice(data.get(skip..).unwrap_or_default());
        skip = 0;
        let Some(last) = tail.iter().rposition(|&b| b == b'\n') else { continue };
        for line in tail[..last].split(|&b| b == b'\n') {
            let c: Vec<&[u8]> = line.split(|&b| b == b'\t').collect();
            if c.len() < 10 || c[0].first() == Some(&b'#') {
                continue;
            }
            let pos: i64 = std::str::from_utf8(c[1])
                .ok()
                .and_then(|s| s.parse().ok())
                .ok_or_else(|| bad(format!("{}: a position that is not a number", vcf.display())))?;
            if pos > end {
                return Ok(());
            }
            if pos > start {
                row(pos, &c)?;
            }
        }
        tail.drain(..=last);
    }
}

/// One VCF call at a single-letter site.
pub(crate) struct Call {
    pub(crate) reference: u8,
    pub(crate) alt: Vec<u8>,
    pub(crate) gt: Vec<u8>,
    pub(crate) dp: i64,
    pub(crate) gq: f64,
}

fn number<T: std::str::FromStr>(field: Option<&&[u8]>, what: &str) -> io::Result<T> {
    let text = std::str::from_utf8(field.copied().unwrap_or(b"0")).unwrap_or("?");
    let text = if text.is_empty() { "0" } else { text };
    text.parse().map_err(|_| bad(format!("a {what} that is not a number: {text:?}")))
}

pub(crate) fn call(c: &[&[u8]]) -> io::Result<Call> {
    // FORMAT keys with the sample's values, the last of a repeated key winning.
    let mut fmt: HashMap<&[u8], &[u8]> = HashMap::new();
    for (k, v) in c[8].split(|&b| b == b':').zip(c[9].split(|&b| b == b':')) {
        fmt.insert(k, v);
    }
    Ok(Call {
        reference: c[3][0],
        alt: c[4].to_vec(),
        gt: fmt.get(&b"GT"[..]).map_or(b"./.".to_vec(), |g| g.to_vec()),
        dp: number(fmt.get(&b"DP"[..]), "depth")?,
        gq: number(fmt.get(&b"GQ"[..]), "genotype quality")?,
    })
}

/// What the human build holds for one chromosome: its genes, and its letters.
struct Human {
    genes: Vec<Value>,
    seq: Vec<u8>,
}

fn find(hay: &[u8], needle: &[u8], from: usize) -> Option<usize> {
    hay.get(from..)?.windows(needle.len()).position(|w| w == needle).map(|j| j + from)
}

fn text(b: &[u8]) -> String {
    String::from_utf8_lossy(b).into_owned()
}

/// One gene's differences, or why it was skipped.
fn build_gene(data: &Path, who: &str, g: &Gene, human: &mut HashMap<String, Human>) -> io::Result<Result<Value, String>> {
    let vcf = data.join(format!("raw/mpi-eva/VCF/{who}/chr{}_mq25_mapab100.vcf.gz", g.chrom));
    if !vcf.exists() || !data.join(format!("raw/mpi-eva/VCF/{who}/chr{}_mq25_mapab100.vcf.gz.tbi", g.chrom)).exists() {
        return Ok(Err(format!("chr{} not downloaded yet", g.chrom)));
    }
    if !human.contains_key(&g.chrom) {
        let build = data.join("build/v0/human");
        let path = build.join(format!("genes/{}.json", g.chrom));
        let genes: Value = serde_json::from_str(&fs::read_to_string(&path)?).map_err(|e| bad(format!("{}: {e}", path.display())))?;
        let genes = genes.as_array().cloned().unwrap_or_default();
        human.insert(g.chrom.clone(), Human { genes, seq: letters::read(&build.join("seq"), &g.chrom)? });
    }
    let h = &human[&g.chrom];
    let Some(gene) = h.genes.iter().find(|x| x["n"] == g.sym.as_str()) else {
        return Ok(Err("gene not found in the human annotation".into()));
    };
    let (gs, ge) = (gene["s"].as_i64().unwrap_or(0), gene["e"].as_i64().unwrap_or(0));
    let ref38 = h.seq.get(gs as usize..ge as usize).ok_or_else(|| bad(format!("{}: past the end of chromosome {}", g.sym, g.chrom)))?;

    let (w0, w1) = (g.start - PAD, g.end + PAD); // the 1-based hg19 window (w0, w1]
    let mut ref19 = vec![b'N'; (w1 - w0) as usize];
    let mut calls: HashMap<i64, Call> = HashMap::new();
    vcf_region(&vcf, w0, w1, |pos, c| {
        if c[3].len() == 1 {
            ref19[(pos - w0 - 1) as usize] = c[3][0];
            calls.insert(pos, call(c)?);
        }
        Ok(())
    })?;

    // Anchor: where do 40-letter probes from the GRCh38 gene sit in the hg19 window? Each shift gets a vote, in the
    // order first seen, so that of two shifts with as many votes the first wins.
    let mut votes: Vec<(i64, u32)> = Vec::new();
    let step = PROBE.max(ref38.len() / 400);
    for i in (0..ref38.len().saturating_sub(PROBE)).step_by(step) {
        let probe = &ref38[i..i + PROBE];
        if let Some(j) = find(&ref19, probe, 0) {
            if find(&ref19, probe, j + 1).is_none() {
                let shift = (w0 + j as i64 + 1) - (gs + i as i64); // hg19 1-based position - GRCh38 0-based position
                match votes.iter_mut().find(|(s, _)| *s == shift) {
                    Some(v) => v.1 += 1,
                    None => votes.push((shift, 1)),
                }
            }
        }
    }
    let Some(&(shift, n)) = votes.iter().reduce(|best, v| if v.1 > best.1 { v } else { best }) else {
        return Ok(Err("could not anchor the gene in hg19".into()));
    };
    if (n as f64) < 0.8 * votes.iter().map(|v| v.1 as f64).sum::<f64>() {
        return Ok(Err("hg19 and GRCh38 differ by more than a simple shift across this gene".into()));
    }

    let mut cds = BTreeSet::new();
    for r in gene["tx"]["cds"].as_array().into_iter().flatten() {
        cds.extend(r[0].as_i64().unwrap_or(0)..r[1].as_i64().unwrap_or(0));
    }
    let (mut variants, mut compared, mut mismatches, mut called, mut cds_called) = (Vec::new(), 0u64, 0u64, 0u64, 0u64);
    let mut uncalled: Vec<[i64; 2]> = Vec::new();
    for p in gs..ge {
        let mut ok = false;
        if let Some(c) = calls.get(&(p + shift)) {
            compared += 1;
            if c.reference != ref38[(p - gs) as usize] {
                mismatches += 1;
            } else if c.gq >= MIN_GQ && !c.gt.contains(&b'.') {
                ok = true;
                called += 1;
                if c.gt != b"0/0" {
                    let alleles: Vec<&[u8]> =
                        std::iter::once(std::slice::from_ref(&c.reference)).chain(c.alt.split(|&b| b == b',')).collect();
                    let pick = |x: &[u8]| -> io::Result<String> {
                        let k: usize = std::str::from_utf8(x)
                            .ok()
                            .and_then(|s| s.parse().ok())
                            .ok_or_else(|| bad(format!("{}: genotype {}", g.sym, text(&c.gt))))?;
                        Ok(text(alleles.get(k).ok_or_else(|| bad(format!("{}: genotype {} names a missing allele", g.sym, text(&c.gt))))?))
                    };
                    let gt: Vec<&[u8]> = c.gt.split(|&b| b == b'/' || b == b'|').collect();
                    let [x, y] = gt[..] else { return Err(bad(format!("{}: genotype {} is not two copies", g.sym, text(&c.gt)))) };
                    variants.push(json!({
                        "p": p, "ref": text(&[c.reference]), "a": pick(x)?, "b": pick(y)?,
                        "dp": c.dp, "gq": c.gq.round_ties_even() as i64, "cds": cds.contains(&p),
                    }));
                }
            }
        }
        if cds.contains(&p) {
            if ok {
                cds_called += 1;
            } else if uncalled.last().is_some_and(|r| r[1] == p) {
                uncalled.last_mut().unwrap()[1] = p + 1;
            } else {
                uncalled.push([p, p + 1]);
            }
        }
    }
    if compared == 0 || mismatches as f64 / compared as f64 > 0.005 {
        return Ok(Err(format!("reference builds disagree at {mismatches} of {compared} positions")));
    }
    Ok(Ok(json!({
        "gene": g.sym, "chrom": g.chrom, "start": gs, "end": ge, "hg19_shift": shift, "anchors": n,
        "span_called": called, "span_length": ge - gs, "reference_mismatches": mismatches,
        "cds_length": cds.len(), "cds_called": cds_called, "uncalled_cds": uncalled, "min_gq": 30, "variants": variants,
    })))
}

/// A whole number with a sign and thousands separators: +149,001.
fn signed(n: i64) -> String {
    let digits = n.unsigned_abs().to_string();
    let mut out = String::new();
    for (i, ch) in digits.chars().enumerate() {
        if i > 0 && (digits.len() - i).is_multiple_of(3) {
            out.push(',');
        }
        out.push(ch);
    }
    format!("{}{out}", if n < 0 { '-' } else { '+' })
}

/// Builds <data>/build/v0/archaic/<who>/: one file per gene that could be placed, and index.json.
pub fn run(who: &str, genes: &[Gene], data: &Path, log: &mut impl Write) -> io::Result<()> {
    let Some(&(id, label, note, citation)) = INDIVIDUALS.iter().find(|i| i.0 == who) else {
        let known: Vec<&str> = INDIVIDUALS.iter().map(|i| i.0).collect();
        return Err(io::Error::new(io::ErrorKind::InvalidInput, format!("unknown individual {who:?}; known: {}", known.join(", "))));
    };
    let out = data.join("build/v0/archaic").join(id);
    fs::create_dir_all(&out)?;
    let mut human = HashMap::new();
    let mut index = Vec::new();
    let mut inputs: Vec<PathBuf> = vec![data.join("build/v0/human/meta.json")]; // the human build the calls are laid onto
    for g in genes {
        let res = match build_gene(data, id, g, &mut human)? {
            Ok(res) => res,
            Err(why) => {
                writeln!(log, "   -- {}: skipped ({why})", g.sym)?;
                continue;
            }
        };
        fs::write(out.join(format!("{}.json", g.sym)), serde_json::to_string(&res).map_err(io::Error::other)?)?;
        index.push(g.sym.clone());
        let vcf = data.join(format!("raw/mpi-eva/VCF/{id}/chr{}_mq25_mapab100.vcf.gz", g.chrom));
        let mut tbi = vcf.clone().into_os_string();
        tbi.push(".tbi");
        inputs.extend([vcf, tbi.into()]);
        let variants = res["variants"].as_array().unwrap();
        writeln!(
            log,
            "   ok {}: shift {}, {} anchors, coding bases called {}/{}, {} differences ({} coding), {} hg19/GRCh38 mismatches",
            g.sym,
            signed(res["hg19_shift"].as_i64().unwrap()),
            res["anchors"],
            res["cds_called"],
            res["cds_length"],
            variants.len(),
            variants.iter().filter(|v| v["cds"] == true).count(),
            res["reference_mismatches"],
        )?;
    }
    let meta = json!({
        "label": label, "note": note, "citation": citation, "id": id, "genes": index,
        "reference": "hg19/GRCh37 calls mapped onto GRCh38 per gene",
        "source": format!("MPI-EVA, http://cdna.eva.mpg.de/neandertal/Vindija/VCF/{id}/"),
        "terms": "Freely available; MPI-EVA asks users to observe the Fort Lauderdale principles. No formal licence.",
        "built_utc": provenance::utc_now(),
        "provenance": provenance::record("evo build archaic", &inputs, data)?,
    });
    fs::write(out.join("index.json"), serde_json::to_string_pretty(&meta).map_err(io::Error::other)?)
}

#[cfg(test)]
pub(crate) mod tests {
    use super::*;
    use crate::gzip::{crc32, deflate, gzip};

    // ----- writing BGZF and tabix, the formats the step reads with its own small reader -----

    /// One BGZF block: a gzip member with the BC extra field that holds the block size.
    fn bgzf_block(data: &[u8]) -> Vec<u8> {
        let body = deflate(data);
        let size = 18 + body.len() + 8;
        let mut out = vec![0x1f, 0x8b, 8, 4, 0, 0, 0, 0, 0, 0xff, 6, 0, b'B', b'C', 2, 0];
        out.extend(((size - 1) as u16).to_le_bytes());
        out.extend(body);
        out.extend(crc32(data).to_le_bytes());
        out.extend((data.len() as u32).to_le_bytes());
        out
    }

    /// Writes a bgzipped VCF (header and rows) in blocks of `block` bytes, and a tabix index next to it whose linear
    /// part points every 16 kb interval at the first record, unless `intervals` gives the virtual offsets to use.
    pub(crate) fn write_vcf(path: &Path, rows: &[String], block: usize, intervals: Option<Vec<u64>>) {
        let header = b"##fileformat=VCFv4.2\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tsample\n";
        let mut text = header.to_vec();
        for r in rows {
            text.extend(r.as_bytes());
            text.push(b'\n');
        }
        let (mut out, mut first) = (Vec::new(), None);
        for (k, piece) in text.chunks(block).enumerate() {
            let k = k * block;
            if first.is_none() && k + piece.len() > header.len() {
                first = Some(((out.len() as u64) << 16) | (header.len() - k) as u64);
            }
            out.extend(bgzf_block(piece));
        }
        out.extend(bgzf_block(b"")); // the empty block that ends a BGZF file
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, &out).unwrap();
        let first = first.unwrap_or(0);
        let offs = intervals.unwrap_or_else(|| vec![first; 20]);
        let mut tbi = b"TBI\x01".to_vec();
        for v in [1i32, 2, 1, 2, 0, b'#' as i32, 0, 2] {
            tbi.extend(v.to_le_bytes());
        }
        tbi.extend(b"1\0");
        tbi.extend(1i32.to_le_bytes()); // one bin
        tbi.extend(4681u32.to_le_bytes());
        tbi.extend(1i32.to_le_bytes());
        tbi.extend(first.to_le_bytes());
        tbi.extend(((out.len() as u64) << 16).to_le_bytes());
        tbi.extend((offs.len() as i32).to_le_bytes());
        for o in offs {
            tbi.extend(o.to_le_bytes());
        }
        let mut p = path.as_os_str().to_owned();
        p.push(".tbi");
        fs::write(p, gzip(&tbi)).unwrap();
    }

    fn row(pos: i64, reference: &str, alt: &str, fmt: &str, sample: &str) -> String {
        format!("1\t{pos}\t.\t{reference}\t{alt}\t.\tPASS\t.\t{fmt}\t{sample}")
    }
    fn hom(pos: i64, reference: &str) -> String {
        row(pos, reference, ".", "GT:DP:GQ", "0/0:20:60")
    }

    // ----- a made-up gene: GRCh38 letters [GS, GE) on chromosome 1, hg19 1-based position = GRCh38 position + SHIFT -----
    const GS: i64 = 1000;
    const GE: i64 = 1400;
    const H0: i64 = 150_001; // the hg19 1-based position of the gene's first letter
    const SHIFT: i64 = H0 - GS;

    fn seq() -> Vec<u8> {
        let mut x = 11u32;
        (0..2000)
            .map(|_| {
                x ^= x << 13;
                x ^= x >> 17;
                x ^= x << 5;
                b"ACGT"[(x >> 7) as usize % 4]
            })
            .collect()
    }
    fn b(p: i64) -> String {
        text(&seq()[p as usize..p as usize + 1])
    }
    fn other(base: &str) -> String {
        match base {
            "A" => "G",
            "C" => "T",
            "G" => "A",
            _ => "C",
        }
        .into()
    }

    struct Setup {
        dir: PathBuf,
        vcf: PathBuf,
    }

    impl Drop for Setup {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.dir);
        }
    }

    fn setup(name: &str) -> Setup {
        let dir = std::env::temp_dir().join(format!("evo-build-archaic-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let human = dir.join("build/v0/human");
        fs::create_dir_all(human.join("genes")).unwrap();
        fs::create_dir_all(human.join("seq")).unwrap();
        let genes = json!([
            {"n": "OTHER", "s": 10, "e": 20},
            {"n": "TST", "s": GS, "e": GE, "st": -1, "tx": {"cds": [[1100, 1150], [1200, 1260]]}},
            {"n": "NOTX", "s": GS, "e": GE},
        ]);
        fs::write(human.join("genes/1.json"), genes.to_string()).unwrap();
        fs::write(human.join("seq/1.seq"), seq()).unwrap();
        fs::write(human.join("meta.json"), "{}").unwrap();
        let vcf = dir.join("raw/mpi-eva/VCF/Altai/chr1_mq25_mapab100.vcf.gz");
        Setup { dir, vcf }
    }

    /// A confident two-copies-of-the-reference call at every gene position, with `special` rows swapped in.
    fn rows(special: &HashMap<i64, String>, skip: &[i64]) -> Vec<String> {
        (GS..GE).filter(|p| !skip.contains(p)).map(|p| special.get(&p).cloned().unwrap_or_else(|| hom(p + SHIFT, &b(p)))).collect()
    }

    fn gene(sym: &str) -> Gene {
        Gene { sym: sym.into(), chrom: "1".into(), start: H0 - 1, end: H0 + 400 }
    }

    fn build(s: &Setup, sym: &str) -> Result<Value, String> {
        build_gene(&s.dir, "Altai", &gene(sym), &mut HashMap::new()).unwrap()
    }

    #[test]
    fn variants_shift_and_uncalled_coding_spans() {
        let s = setup("variants");
        let special: HashMap<i64, String> = [
            (1005, row(1005 + SHIFT, &b(1005), &other(&b(1005)), "GT:DP:GQ", "0/1:12:45")), // one copy differs
            (1105, row(1105 + SHIFT, &b(1105), &other(&b(1105)), "GT:DP:GQ", "1/1:30:99")), // both, in the coding part
            (1110, row(1110 + SHIFT, &b(1110), &format!("{},N", other(&b(1110))), "GT:DP:GQ", "1|2:8:33")), // phased
            (1120, row(1120 + SHIFT, &b(1120), &other(&b(1120)), "GT:DP:GQ", "0/1:5:12")),  // too low a quality
            (1121, row(1121 + SHIFT, &b(1121), ".", "GT:DP:GQ", "./.:0:0")),                // no call
            (1122, row(1122 + SHIFT, &b(1122), ".", "GT", "0/0")),                          // no GQ: not confident
            (1300, hom(1300 + SHIFT, &other(&b(1300)))),                                    // the references disagree
            (1301, row(1301 + SHIFT, &format!("{}A", b(1301)), &b(1301), "GT:DP:GQ", "0/0:20:60")), // an indel row
        ]
        .into();
        let missing: Vec<i64> = (1140..1145).chain([1259]).collect(); // no rows at all, inside the coding part
        let mut r = rows(&special, &missing);
        r.push(hom(H0 + 400 + PAD + 5, "A")); // past the window: reading stops there
        write_vcf(&s.vcf, &r, 3000, None);
        let res = build(&s, "TST").unwrap();
        assert_eq!(res["hg19_shift"], SHIFT);
        assert!(res["anchors"].as_u64().unwrap() > 5);
        assert_eq!((&res["gene"], &res["chrom"], &res["start"], &res["end"]), (&json!("TST"), &json!("1"), &json!(GS), &json!(GE)));
        assert_eq!(res["span_length"], GE - GS);
        assert_eq!(res["reference_mismatches"], 1);
        assert_eq!(res["min_gq"], 30);
        let not_called = 3 + 1 + 1 + missing.len() as i64; // low GQ, ./., no GQ; the mismatch; the indel; missing rows
        assert_eq!(res["span_called"], GE - GS - not_called);
        assert_eq!(res["cds_length"], 50 + 60);
        assert_eq!(res["uncalled_cds"], json!([[1120, 1123], [1140, 1145], [1259, 1260]]));
        assert_eq!(res["cds_called"], 110 - 3 - 5 - 1);
        let v = res["variants"].as_array().unwrap();
        assert_eq!(v.iter().map(|x| x["p"].as_i64().unwrap()).collect::<Vec<_>>(), [1005, 1105, 1110]);
        assert_eq!(v[0], json!({"p": 1005, "ref": b(1005), "a": b(1005), "b": other(&b(1005)), "dp": 12, "gq": 45, "cds": false}));
        assert_eq!((&v[1]["a"], &v[1]["b"], &v[1]["cds"]), (&json!(other(&b(1105))), &json!(other(&b(1105))), &json!(true)));
        assert_eq!((&v[2]["a"], &v[2]["b"], &v[2]["dp"], &v[2]["gq"]), (&json!(other(&b(1110))), &json!("N"), &json!(8), &json!(33)));
    }

    #[test]
    fn quality_rounds_half_to_even_and_bad_genotypes_are_errors() {
        let s = setup("round");
        let special: HashMap<i64, String> = [
            (1005, row(1005 + SHIFT, &b(1005), &other(&b(1005)), "GT:GQ:DP", "0/1:44.5:")), // keys in another order
            (1006, row(1006 + SHIFT, &b(1006), &other(&b(1006)), "GT:DP:GQ", "0/1:3:45.5")),
        ]
        .into();
        write_vcf(&s.vcf, &rows(&special, &[]), 3000, None);
        let res = build(&s, "TST").unwrap();
        let gq: Vec<(i64, i64)> =
            res["variants"].as_array().unwrap().iter().map(|v| (v["gq"].as_i64().unwrap(), v["dp"].as_i64().unwrap())).collect();
        assert_eq!(gq, [(44, 0), (46, 3)]);
        for sample in ["1:9:50", "0/3:9:50", "0/1:x:50"] {
            let special: HashMap<i64, String> = [(1005, row(1005 + SHIFT, &b(1005), &other(&b(1005)), "GT:DP:GQ", sample))].into();
            write_vcf(&s.vcf, &rows(&special, &[]), 3000, None);
            assert!(build_gene(&s.dir, "Altai", &gene("TST"), &mut HashMap::new()).is_err(), "{sample}");
        }
    }

    #[test]
    fn records_are_read_across_block_edges() {
        let s = setup("edges");
        write_vcf(&s.vcf, &rows(&HashMap::new(), &[]), 97, None); // every record straddles a block edge somewhere
        let res = build(&s, "TST").unwrap();
        assert_eq!((&res["span_called"], &res["variants"]), (&json!(GE - GS), &json!([])));
    }

    #[test]
    fn a_gene_without_transcripts_has_no_coding_part() {
        let s = setup("notx");
        write_vcf(&s.vcf, &rows(&HashMap::new(), &[]), 3000, None);
        let res = build(&s, "NOTX").unwrap();
        assert_eq!((&res["cds_length"], &res["cds_called"], &res["uncalled_cds"]), (&json!(0), &json!(0), &json!([])));
    }

    #[test]
    fn too_many_reference_mismatches_are_rejected() {
        let s = setup("mismatch");
        let special: HashMap<i64, String> = (GS + 3..GE).step_by(97).map(|p| (p, hom(p + SHIFT, &other(&b(p))))).collect(); // 5 of 400
        write_vcf(&s.vcf, &rows(&special, &[]), 3000, None);
        assert_eq!(build(&s, "TST"), Err("reference builds disagree at 5 of 400 positions".into()));
    }

    #[test]
    fn a_gene_that_does_not_line_up_with_one_shift_is_rejected() {
        let s = setup("shift");
        let mut r: Vec<String> = (GS..GS + 200).map(|p| hom(p + SHIFT, &b(p))).collect();
        r.extend((GS + 200..GE).map(|p| hom(p + SHIFT + 7, &b(p)))); // 7 letters inserted in hg19
        write_vcf(&s.vcf, &r, 3000, None);
        assert!(build(&s, "TST").unwrap_err().contains("more than a simple shift"));
    }

    #[test]
    fn a_gene_with_no_matching_letters_cannot_be_anchored() {
        let s = setup("anchor");
        write_vcf(&s.vcf, &(GS..GE).map(|p| hom(p + SHIFT, "A")).collect::<Vec<_>>(), 3000, None);
        assert_eq!(build(&s, "TST"), Err("could not anchor the gene in hg19".into()));
    }

    #[test]
    fn an_index_with_no_records_reads_nothing() {
        let s = setup("empty");
        write_vcf(&s.vcf, &rows(&HashMap::new(), &[]), 3000, Some(vec![0; 20]));
        let mut seen = 0;
        vcf_region(&s.vcf, 0, 1_000_000_000, |_, _| {
            seen += 1;
            Ok(())
        })
        .unwrap();
        assert_eq!(seen, 0);
        assert_eq!(build(&s, "TST"), Err("could not anchor the gene in hg19".into()));
    }

    #[test]
    fn region_reading_starts_from_the_index_and_honours_both_ends() {
        let s = setup("region");
        write_vcf(&s.vcf, &[100, 200, 300, 400].map(|p| hom(p, "A")), 40, None);
        let mut seen = Vec::new();
        vcf_region(&s.vcf, 100, 300, |p, _| {
            seen.push(p);
            Ok(())
        })
        .unwrap();
        assert_eq!(seen, [200, 300]);
    }

    #[test]
    fn missing_downloads_and_genes_are_reported() {
        let s = setup("missing");
        assert_eq!(build(&s, "TST"), Err("chr1 not downloaded yet".into()));
        write_vcf(&s.vcf, &rows(&HashMap::new(), &[]), 3000, None);
        assert_eq!(build(&s, "GONE"), Err("gene not found in the human annotation".into()));
    }

    #[test]
    fn the_tabix_reader_refuses_what_it_does_not_understand() {
        let s = setup("tabix");
        fs::create_dir_all(&s.dir).unwrap();
        let bad_tbi = s.dir.join("bad.tbi");
        fs::write(&bad_tbi, gzip(&[b"XXXX".to_vec(), vec![0; 40]].concat())).unwrap();
        assert!(tabix_start(&bad_tbi, 0).unwrap_err().to_string().contains("not a tabix index"));
        fs::write(&bad_tbi, gzip(&[b"TBI\x01".to_vec(), 2i32.to_le_bytes().to_vec(), vec![0; 40]].concat())).unwrap();
        assert!(tabix_start(&bad_tbi, 0).unwrap_err().to_string().contains("one chromosome"));
        fs::write(&bad_tbi, gzip(b"TBI\x01\x01\0\0\0")).unwrap();
        assert!(tabix_start(&bad_tbi, 0).unwrap_err().to_string().contains("ends early"));
    }

    #[test]
    fn run_writes_each_gene_and_an_index() {
        let s = setup("run");
        let special: HashMap<i64, String> = [(1105, row(1105 + SHIFT, &b(1105), &other(&b(1105)), "GT:DP:GQ", "0/1:9:50"))].into();
        write_vcf(&s.vcf, &rows(&special, &[]), 3000, None);
        let mut log = Vec::new();
        run("Altai", &[gene("TST"), Gene { start: H0, end: H0 + 10, ..gene("GONE") }], &s.dir, &mut log).unwrap();
        let log = String::from_utf8(log).unwrap();
        assert!(log.contains("ok TST: shift +149,001"), "{log}");
        assert!(log.contains("1 differences (1 coding)"));
        assert!(log.contains("GONE: skipped (gene not found in the human annotation)"));
        let folder = s.dir.join("build/v0/archaic/Altai");
        let tst: Value = serde_json::from_str(&fs::read_to_string(folder.join("TST.json")).unwrap()).unwrap();
        assert_eq!(tst["variants"][0]["p"], 1105);
        assert!(!folder.join("GONE.json").exists());
        let idx: Value = serde_json::from_str(&fs::read_to_string(folder.join("index.json")).unwrap()).unwrap();
        assert_eq!((&idx["id"], &idx["genes"], &idx["label"]), (&json!("Altai"), &json!(["TST"]), &json!("Altai Neandertal")));
        assert!(idx["citation"].as_str().unwrap().contains("Prüfer et al. 2014"));
        assert!(idx["source"].as_str().unwrap().ends_with("/VCF/Altai/"));
        assert_eq!(idx["built_utc"].as_str().unwrap().len(), 20);
        assert_eq!(idx["provenance"]["inputs"].as_array().map(Vec::len), Some(3), "meta.json, the VCF and its index");
    }

    #[test]
    fn run_refuses_unknown_individuals_and_builds_nothing_without_downloads() {
        let s = setup("who");
        assert!(run("../x", &default_genes(), &s.dir, &mut Vec::new()).unwrap_err().to_string().contains("unknown individual"));
        let mut log = Vec::new();
        run("Denisova", &default_genes(), &s.dir, &mut log).unwrap();
        assert_eq!(String::from_utf8(log).unwrap().matches("not downloaded yet").count(), 9);
        let idx: Value = serde_json::from_str(&fs::read_to_string(s.dir.join("build/v0/archaic/Denisova/index.json")).unwrap()).unwrap();
        assert_eq!(idx["genes"], json!([]));
    }

    #[test]
    fn gene_lists_are_read_from_json() {
        let s = setup("list");
        fs::create_dir_all(&s.dir).unwrap();
        let p = s.dir.join("genes.json");
        fs::write(&p, r#"[["TST", "1", 150000, 150401]]"#).unwrap();
        assert_eq!(read_genes(&p).unwrap(), [Gene { sym: "TST".into(), chrom: "1".into(), start: 150_000, end: 150_401 }]);
        fs::write(&p, r#"{"TST": ["1", 1, 2]}"#).unwrap();
        assert!(read_genes(&p).is_err());
        fs::write(&p, r#"[["TST", 1, 1, 2]]"#).unwrap();
        assert!(read_genes(&p).is_err());
        assert_eq!(signed(-1_234_567), "-1,234,567");
        assert_eq!(signed(0), "+0");
    }
}
