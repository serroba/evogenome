//! `evo build matches`: match the genes of every pair of organisms, the files behind the "Compare two" chapter
//! (was pipeline/build_matches.py).
//!
//! 1. Proteins: for each organism, one protein per protein-coding gene on its chromosomes (organelles are left
//!    out: their genes are copied and inherited differently), translated from the representative transcript that
//!    `evo build genome` chose and the letters it wrote (genetics.rs, letters::read). Proteins shorter than
//!    MIN_LENGTH are left out, too short to match with confidence:
//!    <build>/compare/proteins/<slug>.fa  >NAME@CHROM:START  (START is 0-based)
//! 2. Matches: reciprocal best hits (matches.rs) for every pair of organisms:
//!    <build>/compare/raw/<a>__<b>.tsv    as `evo match` writes them
//! 3. For the site, per pair:
//!    <build>/compare/<a>__<b>.json      {"a", "b", "proteins": {slug: count}, "matches": [...]}
//!    with one match per row: [name_a, chrom_a, start_a, end_a, name_b, chrom_b, start_b, end_b, percent
//!    identical, bits], in the order of the first organism's chromosomes and positions. <a> is the organism whose
//!    meta.json has the lower "order". And <build>/compare/index.json: the pairs and how many genes each shares,
//!    the method, and its provenance (each organism's meta.json, which holds the genome build's own provenance,
//!    and its protein file).
//!
//! A protein file is kept once written, and a pair's matches while they are newer than both its protein files,
//! unless --force. <build> is <data>/build/v0.

use std::collections::{BTreeMap, HashMap};
use std::fs;
use std::io::{self, BufWriter, Write};
use std::path::{Path, PathBuf};

use serde_json::{json, Value};

use crate::build_calls::{clock, thousands};
use crate::{genetics, hash, letters, matches, provenance};

pub const MIN_LENGTH: usize = 30;

#[derive(Debug, Clone)]
pub struct Options {
    pub force: bool,
    /// Proteins shorter than this are left out (MIN_LENGTH; the tests' made-up proteins are shorter).
    pub min_length: usize,
}

impl Default for Options {
    fn default() -> Self {
        Options { force: false, min_length: MIN_LENGTH }
    }
}

fn bad(msg: impl Into<String>) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, msg.into())
}

fn read_json(path: &Path) -> io::Result<Value> {
    let text = fs::read(path).map_err(|e| io::Error::new(e.kind(), format!("{}: {e}", path.display())))?;
    serde_json::from_slice(&text).map_err(|e| bad(format!("{}: {e}", path.display())))
}

fn text<'a>(v: &'a Value, key: &str) -> &'a str {
    v[key].as_str().unwrap_or("")
}

/// The gene's protein, from its representative coding pieces in `seq` (the chromosome's letters). None for a gene
/// without coding pieces. A final stop is dropped; inner stops stay as '*'.
fn protein_of(gene: &Value, seq: &[u8]) -> Option<String> {
    let cds = gene["tx"]["cds"].as_array().filter(|c| !c.is_empty())?;
    let mut dna = Vec::new();
    for piece in cds {
        let (s, e) = (piece[0].as_u64()? as usize, piece[1].as_u64()? as usize);
        dna.extend_from_slice(seq.get(s.min(seq.len())..e.min(seq.len()))?);
    }
    if gene["st"].as_i64().unwrap_or(1) < 0 {
        dna = genetics::revcomp(&dna);
    }
    let mut p = genetics::translate(&dna, gene["tx"]["tt"].as_u64().unwrap_or(1) as u32);
    if p.ends_with('*') {
        p.pop();
    }
    Some(p)
}

fn gene_key(name: &str, chrom: &str, start: u64) -> String {
    format!("{name}@{chrom}:{start}")
}

struct Paths {
    build: PathBuf,
    out: PathBuf,
}

impl Paths {
    fn proteins(&self, slug: &str) -> PathBuf {
        self.out.join("proteins").join(format!("{slug}.fa"))
    }
    fn genes(&self, slug: &str, chrom: &str) -> PathBuf {
        self.build.join(slug).join("genes").join(format!("{chrom}.json"))
    }
}

/// Writes <build>/compare/proteins/<slug>.fa. Returns how many proteins it holds.
fn write_proteins(p: &Paths, slug: &str, meta: &Value, min_length: usize) -> io::Result<usize> {
    let dest = p.proteins(slug);
    fs::create_dir_all(dest.parent().unwrap_or(&p.out))?;
    let part = dest.with_extension("fa.part");
    let mut f = BufWriter::new(fs::File::create(&part)?);
    let mut n = 0;
    for c in meta["chromosomes"].as_array().into_iter().flatten().filter(|c| text(c, "type") == "Chromosome") {
        let chrom = text(c, "name");
        let mut seq = None;
        for g in read_json(&p.genes(slug, chrom))?.as_array().into_iter().flatten() {
            if text(g, "b") != "protein_coding" || g["tx"]["cds"].as_array().is_none_or(Vec::is_empty) {
                continue;
            }
            if seq.is_none() {
                seq = Some(letters::read(&p.build.join(slug).join("seq"), chrom)?);
            }
            if let Some(prot) = protein_of(g, seq.as_deref().unwrap_or_default()).filter(|x| !x.is_empty() && x.len() >= min_length) {
                writeln!(f, ">{}\n{prot}", gene_key(text(g, "n"), chrom, g["s"].as_u64().unwrap_or(0)))?;
                n += 1;
            }
        }
    }
    f.into_inner().map_err(|e| e.into_error())?.sync_all()?;
    fs::rename(&part, &dest)?;
    Ok(n)
}

/// {gene key: [name, chrom, start, end]} for the organism's protein-coding genes, on every chromosome.
fn genes_by_key(p: &Paths, slug: &str, meta: &Value) -> io::Result<HashMap<String, Value>> {
    let mut found = HashMap::new();
    for c in meta["chromosomes"].as_array().into_iter().flatten() {
        let chrom = text(c, "name");
        for g in read_json(&p.genes(slug, chrom))?.as_array().into_iter().flatten().filter(|g| text(g, "b") == "protein_coding") {
            let s = g["s"].as_u64().unwrap_or(0);
            found.insert(gene_key(text(g, "n"), chrom, s), json!([g["n"], chrom, s, g["e"]]));
        }
    }
    Ok(found)
}

/// Rows for the site from `evo match` lines, in the order of the lines.
fn site_rows(tsv: &str, genes_a: &HashMap<String, Value>, genes_b: &HashMap<String, Value>) -> Vec<Value> {
    let mut rows = Vec::new();
    for line in tsv.lines() {
        let f: Vec<&str> = line.split('\t').collect();
        if f.len() != 12 {
            continue;
        }
        let (Some(a), Some(b)) = (genes_a.get(f[0]), genes_b.get(f[1])) else { continue };
        let (Ok(identical), Ok(columns), Ok(bits)) = (f[3].parse::<u64>(), f[5].parse::<u64>(), f[2].parse::<f64>()) else { continue };
        let mut row = a.as_array().cloned().unwrap_or_default();
        row.extend(b.as_array().cloned().unwrap_or_default());
        // Python's round(): to the nearest whole number, exact halves to even
        row.push(json!((100.0 * identical as f64 / columns as f64).round_ties_even() as i64));
        row.push(json!(bits.round_ties_even() as i64));
        rows.push(Value::Array(row));
    }
    rows
}

/// The organisms built so far (every <build>/<slug>/meta.json), in their "order".
fn organisms(build: &Path) -> io::Result<Vec<(String, Value)>> {
    let mut found = Vec::new();
    for e in fs::read_dir(build)? {
        let dir = e?.path();
        let meta = dir.join("meta.json");
        if !meta.exists() {
            continue;
        }
        let m = read_json(&meta)?;
        if m["order"].as_i64().is_none() || m["chromosomes"].as_array().is_none() {
            return Err(bad(format!("{}: no order or chromosomes", meta.display())));
        }
        found.push((dir.file_name().unwrap_or_default().to_string_lossy().into_owned(), m));
    }
    found.sort_by_key(|(_, m)| m["order"].as_i64());
    Ok(found)
}

pub fn run(opts: &Options, data: &Path, log: &mut impl Write) -> io::Result<()> {
    let build = data.join("build/v0");
    let p = Paths { out: build.join("compare"), build };
    let orgs = organisms(&p.build)?;
    let mut counts = BTreeMap::new();
    for (slug, meta) in &orgs {
        let fa = p.proteins(slug);
        if opts.force || !fa.exists() {
            writeln!(log, "{}    proteins: {slug}", clock())?;
            write_proteins(&p, slug, meta, opts.min_length)?;
        }
        counts.insert(slug.clone(), fs::read(&fa)?.iter().filter(|&&b| b == b'>').count());
    }
    writeln!(log, "{} == proteins: {}", clock(), json!(counts))?;

    fs::create_dir_all(p.out.join("raw"))?;
    let made = |f: &Path| fs::metadata(f).and_then(|m| m.modified()).ok();
    let mut index = Vec::new();
    for (i, (a, meta_a)) in orgs.iter().enumerate() {
        for (b, meta_b) in &orgs[i + 1..] {
            let name = format!("{a}__{b}");
            let raw = p.out.join("raw").join(format!("{name}.tsv"));
            let (fa_a, fa_b) = (p.proteins(a), p.proteins(b));
            if opts.force || !raw.exists() || made(&raw) < made(&fa_a).max(made(&fa_b)) {
                let t = std::time::Instant::now();
                let part = raw.with_extension("tsv.part");
                let mut f = BufWriter::new(fs::File::create(&part)?);
                matches::run(&fa_a, &fa_b, false, &mut f)?;
                f.into_inner().map_err(|e| e.into_error())?.sync_all()?;
                fs::rename(&part, &raw)?;
                writeln!(log, "{}    matched {name} in {} s", clock(), t.elapsed().as_secs())?;
            }
            let order: HashMap<&str, usize> =
                meta_a["chromosomes"].as_array().into_iter().flatten().enumerate().map(|(i, c)| (text(c, "name"), i)).collect();
            let mut rows = site_rows(&fs::read_to_string(&raw)?, &genes_by_key(&p, a, meta_a)?, &genes_by_key(&p, b, meta_b)?);
            rows.sort_by_key(|r| (r[1].as_str().and_then(|c| order.get(c)).copied().unwrap_or(999), r[2].as_u64()));
            let proteins = json!({a.as_str(): counts[a], b.as_str(): counts[b]});
            let site = json!({"a": a, "b": b, "proteins": proteins, "matches": rows});
            fs::write(p.out.join(format!("{name}.json")), serde_json::to_string(&site).map_err(io::Error::other)?)?;
            writeln!(
                log,
                "{} == {name}: {} matched genes ({} and {} proteins)",
                clock(),
                thousands(rows.len() as u64),
                thousands(counts[a] as u64),
                thousands(counts[b] as u64)
            )?;
            index.push(json!({"a": a, "b": b, "matches": rows.len(), "proteins": proteins}));
        }
    }
    let method = json!({
        "proteins": "one per protein-coding gene: the representative transcript chosen by evo build genome, translated by this project",
        "matching": "reciprocal best hits of Smith-Waterman alignments (BLOSUM62, gaps 11/1), at least 50 bits and half the shorter protein",
        "source": "NCBI RefSeq annotations, as listed in each organism's meta.json",
        "evo_sha256": hash::sha256_file(&std::env::current_exe()?)?,
    });
    let mut inputs: Vec<PathBuf> = orgs.iter().map(|(s, _)| p.build.join(s).join("meta.json")).collect();
    inputs.extend(orgs.iter().map(|(s, _)| p.proteins(s)));
    let out = json!({"pairs": index, "method": method, "provenance": provenance::record("evo build matches", &inputs, data)?});
    fs::write(p.out.join("index.json"), serde_json::to_string_pretty(&out).map_err(io::Error::other)?)
}

#[cfg(test)]
mod tests {
    use super::*;

    const CODONS: [(char, &str); 20] = [
        ('A', "GCT"),
        ('R', "CGT"),
        ('N', "AAT"),
        ('D', "GAT"),
        ('C', "TGT"),
        ('Q', "CAA"),
        ('E', "GAA"),
        ('G', "GGT"),
        ('H', "CAT"),
        ('I', "ATT"),
        ('L', "CTG"),
        ('K', "AAA"),
        ('M', "ATG"),
        ('F', "TTT"),
        ('P', "CCT"),
        ('S', "TCT"),
        ('T', "ACT"),
        ('W', "TGG"),
        ('Y', "TAT"),
        ('V', "GTT"),
    ];

    fn dna(protein: &str) -> String {
        protein.chars().map(|a| CODONS.iter().find(|(x, _)| *x == a).unwrap().1).collect::<String>() + "TAA"
    }

    /// A deterministic stream of numbers in [0, 1).
    struct Rnd(u64);
    impl Rnd {
        fn next(&mut self) -> f64 {
            self.0 = self.0.wrapping_mul(6_364_136_223_846_793_005).wrapping_add(1_442_695_040_888_963_407);
            (self.0 >> 11) as f64 / (1u64 << 53) as f64
        }
        fn letter(&mut self) -> char {
            CODONS[(self.next() * 20.0) as usize].0
        }
    }

    fn mutate(protein: &str, share: f64, rnd: &mut Rnd) -> String {
        protein.chars().enumerate().map(|(i, a)| if i > 0 && rnd.next() < share { rnd.letter() } else { a }).collect()
    }

    /// A one-chromosome genome (plus a mitochondrion) holding `genes`: (name, protein, strand) in order, None for
    /// a gene that codes for no protein. Returns {name: (start, end)}. `pack`: write the letters two bits each.
    fn write_genome(
        build: &Path,
        slug: &str,
        order: u32,
        genes: &[(&str, Option<&str>, i64)],
        pack: bool,
    ) -> HashMap<String, (usize, usize)> {
        let (mut seq, mut records, mut place) = (String::from("CCCCCCCCCC"), Vec::new(), HashMap::new());
        for &(name, protein, strand) in genes {
            let start = seq.len();
            match protein {
                None => {
                    seq += "ACGTACGTAC";
                    records.push(json!({"n": name, "s": start, "e": seq.len(), "st": 1, "b": "lncRNA"}));
                }
                Some(p) => {
                    let coding = dna(p);
                    seq += &if strand > 0 { coding } else { String::from_utf8(genetics::revcomp(coding.as_bytes())).unwrap() };
                    let cds = [[start, start + 30], [start + 30, seq.len()]]; // two coding pieces, to join
                    records.push(json!({"n": name, "s": start, "e": seq.len(), "st": strand, "b": "protein_coding", "tx": {"cds": cds}}));
                }
            }
            place.insert(name.to_string(), (start, seq.len()));
            seq += "CCCCCCCCCC";
        }
        let out = build.join(slug);
        fs::create_dir_all(out.join("genes")).unwrap();
        fs::create_dir_all(out.join("seq")).unwrap();
        let mt = json!([{"n": "COX1", "s": 0, "e": 9, "st": 1, "b": "protein_coding", "tx": {"cds": [[0, 9]]}}]);
        for (name, rows, letters) in [("1", json!(records), seq.as_str()), ("MT", mt, "ATGTGGTAA")] {
            fs::write(out.join("genes").join(format!("{name}.json")), rows.to_string()).unwrap();
            if pack {
                fs::write(out.join("seq").join(format!("{name}.seq2")), letters::pack(letters.as_bytes()).unwrap()).unwrap();
            } else {
                fs::write(out.join("seq").join(format!("{name}.seq")), letters).unwrap();
            }
        }
        let chroms = json!([{"name": "1", "type": "Chromosome"}, {"name": "MT", "type": "Mitochondrion"}]);
        fs::write(out.join("meta.json"), json!({"slug": slug, "order": order, "chromosomes": chroms}).to_string()).unwrap();
        place
    }

    #[test]
    fn protein_of_reads_both_strands_and_drops_the_stop() {
        let seq = b"CCATGGCTTGGTAACC"; // ATG GCT TGG TAA = M A W stop, at 2..14
        let fwd = json!({"st": 1, "tx": {"cds": [[2, 7], [7, 14]]}});
        assert_eq!(protein_of(&fwd, seq).as_deref(), Some("MAW"));
        let rev_seq = genetics::revcomp(seq); // the same gene on the other strand
        let n = seq.len();
        let rev = json!({"st": -1, "tx": {"cds": [[n - 14, n - 7], [n - 7, n - 2]]}});
        assert_eq!(protein_of(&rev, &rev_seq).as_deref(), Some("MAW"));
        assert_eq!(protein_of(&json!({"st": 1, "tx": {"cds": [[2, 5]], "tt": 2}}), b"CCTGA"), Some("W".into()), "its own table");
        assert_eq!(protein_of(&json!({"st": 1, "tx": {"cds": []}}), seq), None);
        assert_eq!(protein_of(&json!({"st": 1}), seq), None);
    }

    #[test]
    fn site_rows_join_matches_to_gene_places() {
        let a = HashMap::from([("gapA@chromosome:100".to_string(), json!(["gapA", "chromosome", 100, 1100]))]);
        let b = HashMap::from([("GAPDH@12:6534516".to_string(), json!(["GAPDH", "12", 6_534_516, 6_538_374]))]);
        let tsv = "gapA@chromosome:100\tGAPDH@12:6534516\t442.5\t218\t265\t331\t1\t330\t331\t3\t333\t335\n\
                   lost@chromosome:5\tGAPDH@12:6534516\t60.0\t20\t30\t60\t0\t60\t60\t0\t60\t335\n\
                   gapA@chromosome:100\tGAPDH@12:6534516\tmany\t1\t1\t1\t0\t1\t1\t0\t1\t1\n\
                   short line\n";
        assert_eq!(site_rows(tsv, &a, &b), [json!(["gapA", "chromosome", 100, 1100, "GAPDH", "12", 6_534_516, 6_538_374, 66, 442])]);
    }

    #[test]
    fn related_genes_are_matched_placed_and_kept_until_a_protein_file_changes() {
        let d = std::env::temp_dir().join(format!("evo-matches-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        let build = d.join("build/v0");
        let mut rnd = Rnd(7);
        let (one, two): (String, String) = (
            std::iter::once('M').chain((0..90).map(|_| rnd.letter())).collect(),
            std::iter::once('M').chain((0..90).map(|_| rnd.letter())).collect(),
        );
        let tiny = "MKV".repeat(5);
        let yeast = write_genome(
            &build,
            "yeast",
            2,
            &[("ONE1", Some(&one), 1), ("RNA1", None, 1), ("TWO1", Some(&two), -1), ("TINY1", Some(&tiny), 1)],
            true,
        );
        let (two_h, one_h) = (mutate(&two, 0.15, &mut rnd), mutate(&one, 0.15, &mut rnd));
        let human =
            write_genome(&build, "human", 9, &[("TWO", Some(&two_h), 1), ("ONE", Some(&one_h), -1), ("TINY", Some(&tiny), 1)], false);
        fs::create_dir_all(build.join("archaic")).unwrap(); // not an organism

        let go = |o: &Options| {
            let mut log = Vec::new();
            run(o, &d, &mut log).unwrap();
            String::from_utf8(log).unwrap()
        };
        let read = |rel: &str| -> Value { serde_json::from_slice(&fs::read(build.join(rel)).unwrap()).unwrap() };
        let log = go(&Options::default());
        assert!(log.contains("yeast__human: 2 matched genes (2 and 2 proteins)"), "{log}");
        let fa = fs::read_to_string(build.join("compare/proteins/yeast.fa")).unwrap();
        assert_eq!(fa.matches('>').count(), 2, "the short protein, the RNA gene and the mitochondrial gene are left out");
        assert!(fa.contains(&format!(">TWO1@1:{}\n{two}\n", yeast["TWO1"].0)), "read from the other strand");
        let site = read("compare/yeast__human.json");
        assert_eq!((&site["a"], &site["b"]), (&json!("yeast"), &json!("human")), "yeast comes first in order");
        assert_eq!(site["proteins"], json!({"yeast": 2, "human": 2}));
        let rows = site["matches"].as_array().unwrap();
        let names: Vec<(&str, &str)> = rows.iter().map(|r| (r[0].as_str().unwrap(), r[4].as_str().unwrap())).collect();
        assert_eq!(names, [("ONE1", "ONE"), ("TWO1", "TWO")], "in the order of places on the first genome");
        assert_eq!(rows[0].as_array().unwrap()[1..4], [json!("1"), json!(yeast["ONE1"].0), json!(yeast["ONE1"].1)]);
        assert_eq!(rows[0].as_array().unwrap()[5..8], [json!("1"), json!(human["ONE"].0), json!(human["ONE"].1)]);
        let (identical, bits) = (rows[0][8].as_i64().unwrap(), rows[0][9].as_i64().unwrap());
        assert!((70..=95).contains(&identical) && bits > 50, "{identical}% identical, {bits} bits");
        let index = read("compare/index.json");
        assert_eq!(index["pairs"], json!([{"a": "yeast", "b": "human", "matches": 2, "proteins": {"yeast": 2, "human": 2}}]));
        assert!(index["method"]["matching"].as_str().unwrap().contains("reciprocal best hits"));
        assert_eq!(index["method"]["evo_sha256"].as_str().unwrap().len(), 64);
        let files: Vec<&str> = index["provenance"]["inputs"].as_array().unwrap().iter().map(|i| i["file"].as_str().unwrap()).collect();
        assert_eq!(
            files,
            [
                "build/v0/compare/proteins/human.fa",
                "build/v0/compare/proteins/yeast.fa",
                "build/v0/human/meta.json",
                "build/v0/yeast/meta.json"
            ]
        );

        fs::write(build.join("compare/raw/yeast__human.tsv"), "").unwrap(); // a stand-in, newer than both protein files
        go(&Options::default());
        assert_eq!(read("compare/yeast__human.json")["matches"], json!([]), "kept");
        go(&Options { force: true, ..Options::default() }); // the proteins again, and the matches
        assert_eq!(read("compare/yeast__human.json")["matches"].as_array().unwrap().len(), 2);
        go(&Options { force: true, min_length: 1 });
        assert_eq!(read("compare/index.json")["pairs"][0]["proteins"], json!({"yeast": 3, "human": 3}), "the tiny ones too");

        fs::create_dir_all(build.join("fly")).unwrap();
        fs::write(build.join("fly/meta.json"), "{}").unwrap();
        assert!(run(&Options::default(), &d, &mut Vec::new()).unwrap_err().to_string().contains("no order or chromosomes"));
        fs::write(build.join("fly/meta.json"), "not json").unwrap();
        assert!(run(&Options::default(), &d, &mut Vec::new()).is_err());
        fs::remove_dir_all(&d).unwrap();
    }
}
