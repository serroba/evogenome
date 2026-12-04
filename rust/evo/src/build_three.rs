//! `evo build three`: the files behind the "Three kinds of human" chapter (was pipeline/build_three.py).
//!
//! Everything here is on the old human reference hg19/GRCh37, which the archaic genomes, 1000 Genomes and the
//! chimpanzee alignment share. Only the gene positions are moved to GRCh38, the reference the rest of the site uses.
//!
//! 1. Chimpanzee letters: `three::chimp` splits UCSC's net alignment of hg19 to the chimpanzee genome panTro6
//!    into one file per chromosome:   <build>/three/chimp/<chrom>.bin
//! 2. Patterns: `three::run`, per chromosome, walks the Altai Neandertal, the Denisovan, the 2,504 living people
//!    of 1000 Genomes and the chimpanzee together. The archaic genomes are read from their compact copies
//!    (`evo build calls`) when both exist, and from their VCFs otherwise; the answer is the same. At each letter
//!    all of them can be read, it takes the chimpanzee's letter as the older one and records who carries the other,
//!    the newer letter:
//!    <build>/three/raw/<chrom>.tsv            per 100,000 letters: the 27 patterns and nine sums (see three.rs)
//!    <build>/three/raw/<chrom>.sites.tsv      every letter where some, but not all, of them carry a newer letter
//!    A chromosome's files are kept if they are newer than evo, unless --force.
//! 3. For the site, <build>/three/genome.json: totals, the patterns grouped by who carries the newer letter
//!    (GROUPS), how often two genomes differ, per chromosome the groups in windows of 1,000,000 letters, and for
//!    the genes of `evo build archaic` every letter inside the gene where they differ, at its GRCh38 position.
//!
//! <build> is $EVOGENOME_DATA_DIR/build/v0.

use std::collections::BTreeMap;
use std::fs;
use std::io::{self, BufRead, BufReader, BufWriter, Read, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};

use serde_json::{json, Map, Value};

use crate::build_calls::{clock, gunzip, thousands, CHROMS};
use crate::{hash, jobs, provenance, three};

const WINDOW: u64 = 100_000; // what three::run writes
const SITE_WINDOW: u64 = 1_000_000; // what the site gets
const PATTERNS: usize = three::PATTERNS;
const SUM_NAMES: [&str; three::SUMS] = [
    "living_neandertal",
    "living_denisovan",
    "neandertal_denisovan",
    "living_chimpanzee",
    "neandertal_chimpanzee",
    "denisovan_chimpanzee",
    "living_living",
    "neandertal_own",
    "denisovan_own",
];
/// Who carries the newer letter; web/src/kinship.ts has the same groups.
pub(crate) const GROUPS: [&str; 10] =
    ["everyone", "us_all", "us_some", "nean", "deni", "archaic", "nean_us", "deni_us", "all_partly", "none"];

/// The group of a pattern: n and d are the Neandertal's and the Denisovan's copies (0-2), s is living people
/// (0 none, 1 some, 2 all).
pub(crate) fn group_of(n: usize, d: usize, s: usize) -> &'static str {
    if n == 0 && d == 0 && s == 0 {
        return "none";
    }
    if n == 2 && d == 2 && s == 2 {
        return "everyone";
    }
    match (n > 0, d > 0, s > 0) {
        (false, false, true) => ["", "us_some", "us_all"][s],
        (true, false, false) => "nean",
        (false, true, false) => "deni",
        (true, true, false) => "archaic",
        (true, false, true) => "nean_us",
        (false, true, true) => "deni_us",
        _ => "all_partly",
    }
}

fn group_index(pattern: usize) -> usize {
    let g = group_of(pattern / 9, pattern / 3 % 3, pattern % 3);
    GROUPS.iter().position(|&x| x == g).expect("a known group")
}

pub struct Options {
    pub force: bool,
    pub jobs: usize,
    pub chroms: Vec<String>,
}

impl Default for Options {
    fn default() -> Self {
        Options { force: false, jobs: 4, chroms: CHROMS.map(String::from).to_vec() }
    }
}

fn fail(msg: impl Into<String>) -> io::Error {
    io::Error::other(msg.into())
}

struct Paths {
    data: PathBuf,
    build: PathBuf,
    out: PathBuf,
    people: PathBuf,
    mask: PathBuf,
    panel: PathBuf,
    axt: PathBuf,
    reference: PathBuf,
}

impl Paths {
    fn new(data: &Path) -> Paths {
        let build = data.join("build").join("v0");
        let people = data.join("raw/1000genomes/phase3");
        Paths {
            data: data.into(),
            out: build.join("three"),
            mask: people.join("20141020.strict_mask.whole_genome.bed"),
            panel: people.join("integrated_call_samples_v3.20130502.ALL.panel"),
            axt: data.join("raw/ucsc/hg19.panTro6/hg19.panTro6.net.axt.gz"),
            reference: build.join("reference").join("GRCh37"),
            people,
            build,
        }
    }

    fn vcf(&self, who: &str, chrom: &str) -> PathBuf {
        self.data.join("raw/mpi-eva/VCF").join(who).join(format!("chr{chrom}_mq25_mapab100.vcf.gz"))
    }

    fn copy(&self, who: &str, chrom: &str) -> PathBuf {
        self.build.join("calls").join(who).join(format!("{chrom}.calls"))
    }
}

/// The files of one chromosome: Neandertal, Denisovan, living people, mask, chimpanzee letters.
struct Inputs {
    files: [PathBuf; 5],
    /// The archaic genomes are compact copies, read against the reference letters.
    copies: bool,
}

/// One chromosome's files, or None if one is missing.
fn inputs_of(p: &Paths, chrom: &str) -> Option<Inputs> {
    let copies = ["Altai", "Denisova"].map(|w| p.copy(w, chrom));
    let use_copies = copies.iter().all(|f| f.exists()) && p.reference.join(format!("{chrom}.bin")).exists();
    let [altai, deni] = if use_copies { copies } else { ["Altai", "Denisova"].map(|w| p.vcf(w, chrom)) };
    let (prefix, suffix) = (format!("ALL.chr{chrom}.phase3_"), ".genotypes.vcf.gz");
    let mut people: Vec<PathBuf> = fs::read_dir(&p.people)
        .ok()?
        .filter_map(|e| e.ok().map(|e| e.path()))
        .filter(|f| f.file_name().and_then(|n| n.to_str()).is_some_and(|n| n.starts_with(&prefix) && n.ends_with(suffix)))
        .collect();
    people.sort();
    let files = [altai, deni, people.pop()?, p.mask.clone(), p.out.join("chimp").join(format!("{chrom}.bin"))];
    files.iter().all(|f| f.exists()).then_some(Inputs { files, copies: use_copies })
}

fn text(path: &Path) -> io::Result<&str> {
    path.to_str().ok_or_else(|| fail(format!("{} is not a UTF-8 path", path.display())))
}

/// Runs three::run on one chromosome unless its files are newer than evo. Returns whether it ran.
fn run_chromosome(p: &Paths, chrom: &str, inputs: &Inputs, force: bool) -> io::Result<bool> {
    let raw = p.out.join("raw").join(format!("{chrom}.tsv"));
    let made = |f: &Path| fs::metadata(f).and_then(|m| m.modified()).ok();
    if !force && made(&raw) >= made(&std::env::current_exe()?) && raw.exists() {
        return Ok(false);
    }
    let sites = p.out.join("raw").join(format!("{chrom}.sites.tsv"));
    let (raw_part, sites_part) = (raw.with_extension("tsv.part"), sites.with_extension("tsv.part"));
    let f = &inputs.files;
    let reference = if inputs.copies { Some(text(&p.reference)?) } else { None };
    let files = three::Files {
        altai: text(&f[0])?,
        denisova: text(&f[1])?,
        people: text(&f[2])?,
        mask: text(&f[3])?,
        chimp: text(&f[4])?,
        reference,
    };
    let mut out = BufWriter::new(fs::File::create(&raw_part)?);
    three::run(&files, WINDOW, Some(&sites_part), &mut out)?;
    out.flush()?;
    drop(out);
    fs::rename(sites_part, sites)?;
    fs::rename(raw_part, raw)?;
    Ok(true)
}

/// One line of three::run.
struct Row {
    window: usize,
    compared: u64,
    skipped: u64,
    patterns: [u64; PATTERNS],
    sums: [f64; three::SUMS],
}

fn parse_row(line: &str) -> io::Result<Row> {
    let f: Vec<&str> = line.split('\t').collect();
    let bad = || fail(format!("a line three::run did not write: {line:?}"));
    if f.len() != 4 + PATTERNS + three::SUMS {
        return Err(bad());
    }
    let int = |s: &str| s.parse::<u64>().map_err(|_| bad());
    let mut row =
        Row { window: int(f[1])? as usize, compared: int(f[2])?, skipped: int(f[3])?, patterns: [0; PATTERNS], sums: [0.0; three::SUMS] };
    for (slot, x) in row.patterns.iter_mut().zip(&f[4..4 + PATTERNS]) {
        *slot = int(x)?;
    }
    for (slot, x) in row.sums.iter_mut().zip(&f[4 + PATTERNS..]) {
        *slot = x.parse().map_err(|_| bad())?;
    }
    Ok(row)
}

fn round4(x: f64) -> f64 {
    (x * 10_000.0).round() / 10_000.0
}

/// Totals over every chromosome, and per chromosome the groups in windows of SITE_WINDOW letters.
fn summarise(rows: &BTreeMap<String, Vec<Row>>) -> Map<String, Value> {
    let k = (SITE_WINDOW / WINDOW) as usize;
    let (mut compared, mut skipped, mut patterns, mut sums) = (0u64, 0u64, [0u64; PATTERNS], [0f64; three::SUMS]);
    let mut chroms = Map::new();
    for (chrom, rs) in rows {
        let n_bins = rs.iter().map(|r| r.window / k + 1).max().unwrap_or(0);
        let mut bins = vec![vec![0u64; GROUPS.len()]; n_bins]; // compared, then every group but "none"
        for r in rs {
            compared += r.compared;
            skipped += r.skipped;
            for (t, x) in patterns.iter_mut().zip(r.patterns) {
                *t += x;
            }
            for (t, x) in sums.iter_mut().zip(r.sums) {
                *t += x;
            }
            let b = &mut bins[r.window / k];
            b[0] += r.compared;
            for (p, x) in r.patterns.iter().enumerate() {
                let g = group_index(p);
                if GROUPS[g] != "none" {
                    b[1 + g] += x;
                }
            }
        }
        chroms.insert(chrom.clone(), json!(bins));
    }
    let mut groups = Map::new();
    for g in GROUPS {
        groups.insert(g.into(), json!(0));
    }
    for (p, x) in patterns.iter().enumerate() {
        let g = GROUPS[group_index(p)];
        groups[g] = json!(groups[g].as_u64().unwrap_or(0) + x);
    }
    let per_1000: Map<String, Value> = SUM_NAMES
        .iter()
        .zip(sums)
        .map(|(n, s)| (n.to_string(), json!(if compared > 0 { round4(1000.0 * s / compared as f64) } else { 0.0 })))
        .collect();
    let mut out = Map::new();
    out.insert("compared".into(), json!(compared));
    out.insert("skipped".into(), json!(skipped));
    out.insert("patterns".into(), json!(patterns));
    out.insert("groups".into(), Value::Object(groups));
    out.insert("differ_per_1000".into(), Value::Object(per_1000));
    out.insert("window".into(), json!(SITE_WINDOW));
    out.insert("group_order".into(), json!(GROUPS[..GROUPS.len() - 1]));
    out.insert("chromosomes".into(), Value::Object(chroms));
    out
}

fn read_json(path: &Path) -> io::Result<Value> {
    let text = fs::read_to_string(path).map_err(|e| fail(format!("{}: {e}", path.display())))?;
    serde_json::from_str(&text).map_err(|e| fail(format!("{}: {e}", path.display())))
}

/// A gene of `evo build archaic`, with its established hg19 <-> GRCh38 shift.
struct Span {
    gene: String,
    chrom: String,
    start: i64,
    end: i64,
    shift: i64,
}

fn gene_spans(p: &Paths) -> io::Result<Vec<Span>> {
    let mut out: BTreeMap<String, Span> = BTreeMap::new();
    for who in ["Altai", "Denisova"] {
        let dir = p.build.join("archaic").join(who);
        if !dir.join("index.json").exists() {
            continue;
        }
        let index = read_json(&dir.join("index.json"))?;
        for gene in index["genes"].as_array().into_iter().flatten().filter_map(Value::as_str) {
            if out.contains_key(gene) {
                continue;
            }
            let g = read_json(&dir.join(format!("{gene}.json")))?;
            let int = |k: &str| g[k].as_i64().ok_or_else(|| fail(format!("{gene}.json: no whole number {k}")));
            let chrom = g["chrom"].as_str().ok_or_else(|| fail(format!("{gene}.json: no chrom")))?.to_string();
            out.insert(gene.into(), Span { gene: gene.into(), chrom, start: int("start")?, end: int("end")?, shift: int("hg19_shift")? });
        }
    }
    Ok(out.into_values().collect())
}

/// The letters of one gene where the four differ, moved to GRCh38 (0-based) and checked against its letters:
/// [pos, reference, chimpanzee, newer letter, Neandertal copies, Denisovan copies, living (0-2), share, coding].
fn gene_sites(span: &Span, sites: &Path, seq: &[u8], cds: &[(i64, i64)]) -> io::Result<Vec<Value>> {
    let (lo, hi) = (span.start + span.shift, span.end - 1 + span.shift); // hg19, 1-based
    let mut rows = Vec::new();
    for line in BufReader::new(fs::File::open(sites)?).lines() {
        let line = line?;
        let f: Vec<&str> = line.split('\t').collect();
        let bad = || fail(format!("{}: a line three::run did not write: {line:?}", sites.display()));
        let [p19, r, chimp, newer, n, d, s, share] = f[..] else { return Err(bad()) };
        let p19: i64 = p19.parse().map_err(|_| bad())?;
        if p19 < lo {
            continue;
        }
        if p19 > hi {
            break;
        }
        let p = p19 - span.shift;
        if seq.get((p - span.start) as usize).map(|&c| c as char).map(|c| c.to_string()) != Some(r.to_string()) {
            continue; // the two references disagree here
        }
        let int = |x: &str| x.parse::<u8>().map_err(|_| bad());
        let share: f64 = share.parse().map_err(|_| bad())?;
        let coding = cds.iter().any(|&(a, b)| a <= p && p < b);
        rows.push(json!([p, r, chimp, newer, int(n)?, int(d)?, int(s)?, share, coding]));
    }
    Ok(rows)
}

fn genes(p: &Paths, done: &BTreeMap<String, Vec<Row>>, log: &mut impl Write) -> io::Result<Vec<Value>> {
    let mut out = Vec::new();
    for span in gene_spans(p)? {
        let sites = p.out.join("raw").join(format!("{}.sites.tsv", span.chrom));
        if !done.contains_key(&span.chrom) || !sites.exists() {
            continue;
        }
        let human = p.build.join("human");
        let annotated = read_json(&human.join("genes").join(format!("{}.json", span.chrom)))?;
        let g = annotated.as_array().into_iter().flatten().find(|x| x["n"] == span.gene.as_str() && x["s"] == span.start);
        let cds: Vec<(i64, i64)> = g
            .and_then(|g| g["tx"]["cds"].as_array())
            .into_iter()
            .flatten()
            .filter_map(|c| Some((c[0].as_i64()?, c[1].as_i64()?)))
            .collect();
        let mut f = fs::File::open(human.join("seq").join(format!("{}.seq", span.chrom)))?;
        f.seek(SeekFrom::Start(span.start as u64))?;
        let mut seq = Vec::new();
        f.take((span.end - span.start) as u64).read_to_end(&mut seq)?;
        seq.make_ascii_uppercase();
        let rows = gene_sites(&span, &sites, &seq, &cds)?;
        let coding = rows.iter().filter(|r| r[8] == true).count();
        writeln!(log, "{}    {}: {} letters where they differ ({coding} coding)", clock(), span.gene, rows.len())?;
        out.push(json!({"gene": span.gene, "chrom": span.chrom, "start": span.start, "end": span.end, "cds": cds, "sites": rows}));
    }
    Ok(out)
}

fn people_count(p: &Paths) -> io::Result<usize> {
    let text = fs::read_to_string(&p.panel).map_err(|e| fail(format!("{}: {e}", p.panel.display())))?;
    Ok(text.lines().filter(|l| !l.trim().is_empty()).count().saturating_sub(1)) // one header line
}

pub fn run(opts: &Options, data: &Path, log: &mut impl Write) -> io::Result<()> {
    let p = Paths::new(data);
    fs::create_dir_all(p.out.join("raw"))?;
    if opts.force || !opts.chroms.iter().all(|c| p.out.join("chimp").join(format!("{c}.bin")).exists()) {
        writeln!(log, "{} == chimpanzee letters", clock())?;
        gunzip(&p.axt, false, |text| three::chimp(text, &p.out.join("chimp")))?;
    }
    let ready: Vec<(String, Inputs)> = opts.chroms.iter().filter_map(|c| Some((c.clone(), inputs_of(&p, c)?))).collect();
    jobs::parallel(
        ready.iter().collect(),
        opts.jobs,
        |(c, inputs)| run_chromosome(&p, c, inputs, opts.force),
        |(c, _), ran| {
            if ran? {
                writeln!(log, "{}    chromosome {c} done", clock())?;
            }
            Ok(())
        },
    )?;
    let mut rows = BTreeMap::new();
    for (c, _) in &ready {
        let text = fs::read_to_string(p.out.join("raw").join(format!("{c}.tsv")))?;
        rows.insert(c.clone(), text.lines().filter(|l| !l.trim().is_empty()).map(parse_row).collect::<io::Result<Vec<_>>>()?);
    }
    let mut meta = summarise(&rows);
    let groups = serde_json::to_string(&meta["groups"]).unwrap_or_default();
    writeln!(
        log,
        "{} == {} letters compared on {} chromosomes: {groups}",
        clock(),
        thousands(meta["compared"].as_u64().unwrap_or(0)),
        rows.len()
    )?;
    meta.insert("genes".into(), json!(genes(&p, &rows, log)?));
    meta.insert("people".into(), json!(people_count(&p)?));
    meta.insert("reference".into(), json!("hg19/GRCh37 (gene positions moved to GRCh38)"));
    meta.insert("min_gq".into(), json!(30));
    meta.insert(
        "method".into(),
        json!({
            "compared": "letters where the Altai Neandertal and the Denisovan both have a confident call (genotype quality \
                30 or more, in the stretches the original study marked as reliably mappable), the 1000 Genomes strict mask \
                marks living people's calls as reliable, the chimpanzee has an aligned letter, and no more than two \
                different letters occur among them",
            "older_letter": "the chimpanzee's (panTro6, aligned to hg19 by UCSC)",
            "living": "1000 Genomes phase 3: no row means everyone carries the reference letter",
            "evo_sha256": hash::sha256_file(&std::env::current_exe()?)?,
        }),
    );
    let mut inputs = vec![p.axt.clone(), p.panel.clone()];
    for (c, i) in &ready {
        inputs.extend(i.files[..4].iter().cloned());
        if i.copies {
            // the VCFs behind the compact copies
            inputs.extend(["Altai", "Denisova"].map(|w| p.vcf(w, c)).into_iter().filter(|f| f.exists()));
        }
    }
    meta.insert("provenance".into(), provenance::record("evo build three", &inputs, &p.data)?);
    let path = p.out.join("genome.json");
    fs::write(path.with_extension("json.part"), serde_json::to_string(&Value::Object(meta))?)?;
    fs::rename(path.with_extension("json.part"), path)
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::build_calls;

    // a made-up gene: GRCh38 letters [GS, GE) on chromosome 1; hg19 1-based position = GRCh38 position + SHIFT
    const GS: i64 = 1000;
    const GE: i64 = 1400;
    const H0: i64 = 150_001;
    const SHIFT: i64 = H0 - GS;
    const CDS: [(i64, i64); 2] = [(1100, 1150), (1200, 1260)];
    const FIRST: i64 = H0 - 5; // the hg19 positions both archaic genomes have a row for
    const LAST: i64 = H0 + 410;
    const OFF_MASK: (i64, i64) = (H0 + 301, H0 + 350); // 1-based, both ends in: left out by the strict mask
    const MISMATCH: i64 = GS + 70; // where the GRCh38 letters written below disagree with hg19

    /// 2,000 GRCh38 letters, made up but always the same.
    fn seq() -> Vec<u8> {
        let mut x: u64 = 11;
        (0..2000)
            .map(|_| {
                x = x.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1_442_695_040_888_963_407);
                b"ACGT"[(x >> 33) as usize % 4]
            })
            .collect()
    }

    fn other(c: u8) -> u8 {
        match c {
            b'A' => b'G',
            b'C' => b'T',
            b'G' => b'A',
            _ => b'C',
        }
    }

    /// The hg19 letter at a 1-based position: the gene's GRCh38 letters inside it, a fixed pattern outside.
    fn ref19(pos: i64, seq: &[u8]) -> u8 {
        if (H0..H0 + (GE - GS)).contains(&pos) {
            seq[(GS + pos - H0) as usize]
        } else {
            b"ACGT"[(pos % 4) as usize]
        }
    }

    fn put(path: &Path, bytes: &[u8]) {
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, bytes).unwrap();
    }

    const HEAD: &str = "##fileformat=VCFv4.1\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tsample\n";

    /// Every input of one chromosome. Planted letters (hg19): H0-3 Neandertal one copy; H0+10 the chimpanzee
    /// differs, all three carry the reference: everyone; H0+20 Neandertal one copy; H0+30 both archaic, both
    /// copies; H0+40 both archaic carry the chimpanzee's letter, the reference the newer one: all of us; H0+50 a
    /// quarter of living copies: some of us; H0+70 Denisovan (where the two references disagree); H0+100
    /// Denisovan, in the coding part; H0+405 Neandertal one copy, past the gene.
    fn plant(d: &Path) -> Paths {
        let p = Paths::new(d);
        let s = seq();
        let r = |pos: i64| ref19(pos, &s);
        let mut chimp: BTreeMap<i64, u8> = (FIRST..=LAST).map(|pos| (pos, r(pos))).collect();
        chimp.insert(H0 + 10, other(r(H0 + 10)));
        chimp.insert(H0 + 40, other(r(H0 + 40)));
        let planted: [(i64, &str, &str); 9] = [
            (H0 - 3, "Altai", "0/1"),
            (H0 + 20, "Altai", "0/1"),
            (H0 + 30, "Altai", "1/1"),
            (H0 + 30, "Denisova", "1/1"),
            (H0 + 40, "Altai", "1/1"),
            (H0 + 40, "Denisova", "1/1"),
            (MISMATCH + SHIFT, "Denisova", "0/1"),
            (H0 + 100, "Denisova", "1/1"),
            (H0 + 405, "Altai", "0/1"),
        ];
        for who in ["Altai", "Denisova"] {
            let mut body = String::from(HEAD);
            for pos in FIRST..=LAST {
                let gt = planted.iter().find(|&&(q, w, _)| q == pos && w == who).map_or("0/0", |x| x.2);
                let alt = if pos == H0 + 40 {
                    chimp[&pos] as char
                } else if gt != "0/0" {
                    other(r(pos)) as char
                } else {
                    '.'
                };
                body += &format!("1\t{pos}\t.\t{}\t{alt}\t.\tPASS\t.\tGT:DP:GQ\t{gt}:20:60\n", r(pos) as char);
            }
            put(&p.vcf(who, "1"), &crate::gzip::gzip(body.as_bytes()));
        }
        let p50 = H0 + 50;
        let living = format!(
            "#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\n1\t{p50}\t.\t{}\t{}\t100\tPASS\tAC=1;AN=4\tGT\t0|1\t0|0\n1\t{}\t.\t{}T\t{}\t100\tPASS\tAC=2;AN=4\tGT\t0|1\t0|1\n",
            r(p50) as char,
            other(r(p50)) as char,
            p50 + 1,
            r(p50 + 1) as char,
            r(p50 + 1) as char
        );
        put(&p.people.join("ALL.chr1.phase3_test.genotypes.vcf.gz"), &crate::gzip::gzip(living.as_bytes()));
        let mask =
            format!("chr1\t{}\t{}\tstrict\nchr1\t{}\t{}\tstrict\nchr2\t0\t10\tstrict\n", FIRST - 1, OFF_MASK.0 - 1, OFF_MASK.1, LAST + 100);
        put(&p.mask, mask.as_bytes());
        put(&p.panel, b"sample\tpop\tsuper_pop\tgender\nP1\tYRI\tAFR\tfemale\nP2\tGBR\tEUR\tmale\n");
        let human: String = (FIRST..=LAST).map(|pos| r(pos) as char).collect();
        let chimps: String = chimp.values().map(|&c| c as char).collect();
        let axt = format!("##matrix=test\n0 chr1 {FIRST} {LAST} chr1 1 {} + 100\n{human}\n{chimps}\n\n", LAST - FIRST + 1);
        put(&p.axt, &crate::gzip::gzip(axt.as_bytes()));
        let archaic = p.build.join("archaic/Altai");
        put(&archaic.join("index.json"), br#"{"genes": ["TST"]}"#);
        put(&archaic.join("TST.json"), json!({"chrom": "1", "start": GS, "end": GE, "hg19_shift": SHIFT}).to_string().as_bytes());
        put(&p.build.join("human/genes/1.json"), json!([{"n": "TST", "s": GS, "e": GE, "tx": {"cds": CDS}}]).to_string().as_bytes());
        let mut human38 = s.clone();
        human38[MISMATCH as usize] = other(human38[MISMATCH as usize]);
        put(&p.build.join("human/seq/1.seq"), &human38.to_ascii_lowercase());
        p
    }

    fn tmp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("evo-build-three-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    fn go(d: &Path, force: bool) -> io::Result<(Value, String)> {
        let mut log = Vec::new();
        let o = Options { force, jobs: 2, chroms: vec!["1".into(), "X".into()] };
        run(&o, d, &mut log)?;
        Ok((read_json(&Paths::new(d).out.join("genome.json"))?, String::from_utf8(log).unwrap()))
    }

    #[test]
    fn every_pattern_has_a_group_and_every_group_a_pattern() {
        assert_eq!([group_of(0, 0, 0), group_of(2, 2, 2), group_of(0, 0, 2), group_of(0, 0, 1)], ["none", "everyone", "us_all", "us_some"]);
        assert_eq!(
            [group_of(1, 0, 0), group_of(0, 2, 0), group_of(1, 2, 0), group_of(2, 0, 1), group_of(0, 1, 2), group_of(1, 1, 1)],
            ["nean", "deni", "archaic", "nean_us", "deni_us", "all_partly"]
        );
        let mut seen: Vec<usize> = (0..PATTERNS).map(group_index).collect();
        seen.sort_unstable();
        seen.dedup();
        assert_eq!(seen.len(), GROUPS.len());
    }

    #[test]
    fn windows_are_merged_into_the_site_window() {
        let mut pats = [0u64; PATTERNS];
        pats[9] = 3; // Neandertal, one copy
        pats[2] = 1; // all of us
        let line = ["1", "12", "100", "7"]
            .map(String::from)
            .into_iter()
            .chain(pats.iter().map(u64::to_string))
            .chain(std::iter::repeat_n("1.5".to_string(), 9))
            .collect::<Vec<_>>()
            .join("\t");
        let row = parse_row(&line).unwrap();
        assert_eq!((row.window, row.compared, row.skipped), (12, 100, 7));
        let mut zero = [0u64; PATTERNS];
        zero[0] = 50;
        let rows =
            BTreeMap::from([("1".to_string(), vec![row, Row { window: 3, compared: 50, skipped: 0, patterns: zero, sums: [0.0; 9] }])]);
        let out = summarise(&rows);
        assert_eq!(
            (out["compared"].as_u64(), out["skipped"].as_u64(), out["groups"]["nean"].as_u64(), out["groups"]["none"].as_u64()),
            (Some(150), Some(7), Some(3), Some(50))
        );
        assert_eq!(out["differ_per_1000"]["living_neandertal"], 10.0);
        let bins = out["chromosomes"]["1"].as_array().unwrap();
        assert_eq!(bins.len(), 2, "windows 3 and 12 of 100,000 letters fall in the first two millions");
        assert_eq!((bins[0][0].as_u64(), bins[1][0].as_u64()), (Some(50), Some(100)));
        let order = out["group_order"].as_array().unwrap();
        let at = |g: &str| 1 + order.iter().position(|x| x == g).unwrap();
        assert_eq!((bins[1][at("nean")].as_u64(), bins[1][at("us_all")].as_u64()), (Some(3), Some(1)));
        assert_eq!(summarise(&BTreeMap::new())["differ_per_1000"]["living_living"], 0.0);
        assert!(parse_row("1\t2").is_err());
        assert!(parse_row(&line.replace("100", "x")).is_err());
    }

    #[test]
    fn from_the_four_genomes_to_the_site() {
        let d = tmp("e2e");
        let p = plant(&d);
        let (t, log) = go(&d, false).unwrap();
        assert!(log.contains("== chimpanzee letters") && log.contains("chromosome 1 done"), "{log}");
        assert!(log.contains("TST: 5 letters where they differ (1 coding)"), "{log}");
        let width = OFF_MASK.1 - OFF_MASK.0 + 1;
        assert_eq!(t["skipped"], width);
        assert_eq!(t["compared"], LAST - FIRST + 1 - width);
        let g = &t["groups"];
        let want = [
            ("everyone", 1),
            ("nean", 3),
            ("deni", 2),
            ("archaic", 1),
            ("us_all", 1),
            ("us_some", 1),
            ("nean_us", 0),
            ("deni_us", 0),
            ("all_partly", 0),
        ];
        for (k, n) in want {
            assert_eq!(g[k], n, "{k}");
        }
        assert_eq!(t["patterns"].as_array().unwrap().iter().filter_map(Value::as_u64).sum::<u64>(), t["compared"].as_u64().unwrap());
        assert_eq!(t["chromosomes"].as_object().unwrap().keys().collect::<Vec<_>>(), ["1"], "X is not there");
        assert_eq!(t["people"], 2);
        let gene = &t["genes"][0];
        assert_eq!((&gene["gene"], &gene["start"], &gene["cds"]), (&json!("TST"), &json!(GS), &json!(CDS)));
        let sites = gene["sites"].as_array().unwrap();
        let at: Vec<i64> = sites.iter().map(|s| s[0].as_i64().unwrap()).collect();
        assert_eq!(at, [GS + 20, GS + 30, GS + 40, GS + 50, GS + 100], "the mismatch is dropped");
        let s = seq();
        assert_eq!(sites[0].as_array().unwrap()[4..7], [json!(1), json!(0), json!(0)]);
        assert_eq!(sites[2][2], (other(s[(GS + 40) as usize]) as char).to_string(), "the chimpanzee's letter");
        assert_eq!(sites[2][3], (s[(GS + 40) as usize] as char).to_string(), "the reference holds the newer letter");
        assert_eq!((&sites[3][6], &sites[3][7]), (&json!(1), &json!(0.25)));
        assert_eq!(sites.iter().map(|x| x[8] == true).collect::<Vec<_>>(), [false, false, false, false, true]);
        assert_eq!(t["provenance"]["code"]["script"], "evo build three");
        let files: Vec<&str> = t["provenance"]["inputs"].as_array().unwrap().iter().filter_map(|i| i["file"].as_str()).collect();
        assert!(files.contains(&"raw/ucsc/hg19.panTro6/hg19.panTro6.net.axt.gz"), "{files:?}");
        assert!(files.contains(&"raw/mpi-eva/VCF/Denisova/chr1_mq25_mapab100.vcf.gz"), "{files:?}");
        assert_eq!(t["method"]["evo_sha256"].as_str().unwrap().len(), 64);

        // a second run reuses what was written; --force runs it again
        assert!(!go(&d, false).unwrap().1.contains("done"));
        assert!(go(&d, true).unwrap().1.contains("chromosome 1 done"));

        // from compact copies of the archaic genomes: the same answer
        let fasta: String = (1..=LAST + 9).map(|pos| ref19(pos, &s) as char).collect();
        let fa = d.join("raw/1000genomes/GRCh37/human_g1k_v37.fasta.gz");
        put(&fa, &crate::gzip::gzip(format!(">1\n{fasta}\n").as_bytes()));
        put(&fa.with_extension("fai"), format!("1\t{}\t3\t{0}\t{}\n", fasta.len(), fasta.len() + 1).as_bytes());
        let o = build_calls::Options { jobs: 2, chroms: vec!["1".into()], ..build_calls::Options::default() };
        build_calls::run(&o, &d, &mut Vec::new()).unwrap();
        assert!(inputs_of(&p, "1").unwrap().copies);
        let (c, _) = go(&d, true).unwrap();
        for k in ["compared", "skipped", "patterns", "groups", "differ_per_1000", "chromosomes", "genes"] {
            assert_eq!(c[k], t[k], "{k}");
        }
        let files: Vec<&str> = c["provenance"]["inputs"].as_array().unwrap().iter().filter_map(|i| i["file"].as_str()).collect();
        assert!(
            files.contains(&"build/v0/calls/Altai/1.calls") && files.contains(&"raw/mpi-eva/VCF/Altai/chr1_mq25_mapab100.vcf.gz"),
            "{files:?}"
        );
        fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn broken_inputs_stop_the_build() {
        let d = tmp("bad");
        let p = plant(&d);
        put(&p.axt, b"not gzip");
        assert!(go(&d, false).unwrap_err().to_string().contains("gzip -dc"));
        let d2 = tmp("bad2");
        let p2 = plant(&d2);
        put(&p2.build.join("archaic/Altai/TST.json"), b"{\"chrom\": \"1\"}");
        assert!(go(&d2, false).unwrap_err().to_string().contains("no whole number start"));
        put(&p2.build.join("archaic/Altai/TST.json"), b"not json");
        assert!(go(&d2, false).unwrap_err().to_string().contains("TST.json"));
        fs::remove_file(&p2.panel).unwrap();
        fs::remove_dir_all(p2.build.join("archaic")).unwrap();
        assert!(go(&d2, false).unwrap_err().to_string().contains(".panel"));
        let sites = p2.out.join("raw/1.sites.tsv");
        put(&sites, b"x\n");
        let span = Span { gene: "TST".into(), chrom: "1".into(), start: GS, end: GE, shift: SHIFT };
        assert!(gene_sites(&span, &sites, b"", &[]).is_err());
        fs::remove_dir_all(&d).unwrap();
        fs::remove_dir_all(&d2).unwrap();
    }
}
