//! `evo build reading [GENE]`: one gene's letters exactly as each genome carries them, so that the browser can run
//! the read itself — cut out the introns, copy the letters into RNA, step three at a time and build the protein —
//! instead of being handed the answer. The first simulation on the site: nothing here is the result of reading,
//! only the letters a cell would start from.
//!
//! The genomes are the human reference (GRCh38), the Altai Neandertal and the Denisovan. The archaic letters come
//! from `evo build archaic-letters` (archaic_letters.rs), already moved onto GRCh38, so all three share one set of
//! positions and the browser can line them up letter by letter.
//!
//! A letter is written as the genome carries it, or `N` where that genome was not read there, or where its two
//! copies disagree — those are listed separately under "two", so nothing is quietly dropped.
//!
//! Input:  <data>/build/v0/human/genes/<C>.json, <data>/build/v0/human/seq/<C>.2bit.gz,
//!         <data>/build/v0/archaic/letters/<WHO>/<C>.arc
//! Output: <data>/build/v0/reading/<GENE>.json, and <data>/build/v0/reading/index.json naming the genes built

use crate::archaic_letters::{letters_of, Chrom, WHO};
use crate::build_calls::CHROMS;
use crate::{letters, provenance};
use serde_json::{json, Map, Value};
use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};

/// The longest gene this step will write out, in letters: the whole stretch is sent to the browser.
pub const MAX_SPAN: u32 = 50_000;

pub struct Options {
    /// The gene to write, by name. TAS2R38 by default: short, read in both archaic genomes, and the chapter
    /// "Three kinds of human" already tells the reader about one of its letters.
    pub gene: String,
}

impl Default for Options {
    fn default() -> Self {
        Options { gene: "TAS2R38".into() }
    }
}

fn invalid(msg: impl Into<String>) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, msg.into())
}

/// Both ends of a `[start, end]` pair.
fn span(v: &Value) -> Option<(u32, u32)> {
    Some((v.get(0)?.as_u64()? as u32, v.get(1)?.as_u64()? as u32))
}

fn spans(tx: &Value, key: &str) -> Vec<(u32, u32)> {
    tx.get(key).and_then(Value::as_array).map_or(Vec::new(), |a| a.iter().filter_map(span).collect())
}

/// The gene by that name, and the chromosome it is on. Names are compared without case.
pub fn find(data: &Path, name: &str) -> io::Result<(String, Value)> {
    let dir = data.join("build/v0/human/genes");
    for chrom in CHROMS {
        let file = dir.join(format!("{chrom}.json"));
        let Ok(bytes) = fs::read(&file) else { continue };
        let genes: Value = serde_json::from_slice(&bytes).map_err(|e| invalid(format!("{}: {e}", file.display())))?;
        for gene in genes.as_array().map_or(&[][..], Vec::as_slice) {
            if gene["n"].as_str().is_some_and(|n| n.eq_ignore_ascii_case(name)) {
                return Ok(((*chrom).to_string(), gene.clone()));
            }
        }
    }
    Err(invalid(format!("no gene called \"{name}\" in the human genes built (build/v0/human/genes)")))
}

/// One genome's letters along `start..end`: the letters, and the positions where its two copies differ.
/// `None` for a position means not read; a position whose copies disagree is written `N` and listed.
fn stretch(g: &Chrom, start: u32, end: u32, reference: &[u8]) -> (String, Vec<Value>) {
    let (mut dna, mut two) = (String::with_capacity((end - start) as usize), Vec::new());
    for p in start..end {
        let here = reference.get(p as usize).copied().unwrap_or(b'N').to_ascii_uppercase();
        dna.push(char::from(if p >= g.length || !g.is_read(p) {
            b'N'
        } else {
            match g.sites.binary_search_by_key(&p, |s| s.0) {
                Ok(k) => match letters_of(g.sites[k].1) {
                    (a, b) if a == b => a,
                    (a, b) => {
                        two.push(json!({"at": p - start, "copies": format!("{}/{}", a as char, b as char)}));
                        b'N'
                    }
                },
                Err(_) => here,
            }
        }));
    }
    (dna, two)
}

/// The human reference as a genome that was read everywhere it has a letter.
fn reference_genome(reference: &[u8]) -> Chrom {
    let mut c = Chrom::new(reference.len() as u32);
    for (p, &l) in reference.iter().enumerate() {
        if matches!(l.to_ascii_uppercase(), b'A' | b'C' | b'G' | b'T') {
            c.set_read(p as u32);
        }
    }
    c
}

/// What one genome contributes to the file.
fn entry(id: &str, name: &str, g: &Chrom, start: u32, end: u32, reference: &[u8]) -> Value {
    let (dna, two) = stretch(g, start, end, reference);
    let unread = dna.bytes().filter(|&b| b == b'N').count();
    json!({"id": id, "name": name, "dna": dna, "unread": unread, "two": two})
}

pub fn run(opts: &Options, data: &Path, log: &mut impl Write) -> io::Result<()> {
    let (chrom, gene) = find(data, &opts.gene)?;
    let name = gene["n"].as_str().unwrap_or(&opts.gene).to_string();
    let tx = gene.get("tx").ok_or_else(|| invalid(format!("{name} has no transcript built")))?;
    let (cds, exons) = (spans(tx, "cds"), spans(tx, "ex"));
    if cds.is_empty() {
        return Err(invalid(format!("{name} has no coding stretch: this step reads a gene into protein")));
    }
    let (start, end) = (gene["s"].as_u64().unwrap_or(0) as u32, gene["e"].as_u64().unwrap_or(0) as u32);
    if end <= start {
        return Err(invalid(format!("{name} has no length")));
    }
    if end - start > MAX_SPAN {
        return Err(invalid(format!(
            "{name} is {} letters long; this step sends the whole gene to the browser and stops above {MAX_SPAN}",
            end - start
        )));
    }

    let seq = data.join("build/v0/human/seq");
    let reference = letters::read(&seq, &chrom)?;
    let mut inputs: Vec<PathBuf> = vec![data.join(format!("build/v0/human/genes/{chrom}.json"))];
    let mut genomes = vec![entry("human", "Human reference", &reference_genome(&reference), start, end, &reference)];
    for (who, slug) in WHO {
        let file = data.join(format!("build/v0/archaic/letters/{who}/{chrom}.arc"));
        let bytes = fs::read(&file).map_err(|e| io::Error::new(e.kind(), format!("{}: {e}", file.display())))?;
        let g = Chrom::from_bytes(&bytes)?;
        let name = if who == "Altai" { "Altai Neandertal" } else { "Denisovan" };
        genomes.push(entry(slug, name, &g, start, end, &reference));
        inputs.push(file);
    }

    for g in &genomes {
        writeln!(
            log,
            "   {} {}: {} letters, {} not read, {} with two different copies",
            if g["unread"].as_u64() == Some(0) { "ok" } else { ".." },
            g["name"].as_str().unwrap_or("?"),
            (end - start),
            g["unread"],
            g["two"].as_array().map_or(0, Vec::len),
        )?;
    }

    let pairs = |v: &[(u32, u32)]| -> Value { v.iter().map(|&(s, e)| json!([s - start, e - start])).collect() };
    let mut gene_out = Map::new();
    gene_out.insert("name".into(), json!(name));
    gene_out.insert("description".into(), gene["d"].clone());
    gene_out.insert("chrom".into(), json!(chrom));
    gene_out.insert("start".into(), json!(start));
    gene_out.insert("end".into(), json!(end));
    gene_out.insert("strand".into(), json!(gene["st"].as_i64().unwrap_or(1)));
    gene_out.insert("transcript".into(), tx["id"].clone());
    gene_out.insert("table".into(), json!(tx.get("tt").and_then(Value::as_u64).unwrap_or(1)));
    gene_out.insert("exons".into(), pairs(&exons));
    gene_out.insert("cds".into(), pairs(&cds));

    let out = data.join("build/v0/reading");
    fs::create_dir_all(&out)?;
    let doc = json!({
        "reference": "GRCh38",
        "gene": Value::Object(gene_out),
        "genomes": genomes,
        "provenance": provenance::record("evo build reading", &inputs, data)?,
    });
    fs::write(out.join(format!("{name}.json")), serde_json::to_string_pretty(&doc).map_err(io::Error::other)?)?;
    index(&out)
}

/// Lists the genes built, so the site can show one without being told in its own code which exist.
fn index(out: &Path) -> io::Result<()> {
    let mut genes: Vec<String> = Vec::new();
    for entry in fs::read_dir(out)? {
        let path = entry?.path();
        let stem = path.file_stem().and_then(|s| s.to_str()).unwrap_or("");
        if path.extension().is_some_and(|e| e == "json") && stem != "index" {
            genes.push(stem.to_string());
        }
    }
    genes.sort();
    fs::write(out.join("index.json"), serde_json::to_string_pretty(&json!({"genes": genes})).map_err(io::Error::other)?)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// A data folder with one chromosome of `seq` letters, one gene record, and `arc` letters for both archaics.
    fn setup(dir: &Path, seq: &[u8], gene: Value, read: &[(u32, u32)], sites: &[(u32, u8)]) {
        let human = dir.join("build/v0/human");
        fs::create_dir_all(human.join("genes")).unwrap();
        fs::create_dir_all(human.join("seq")).unwrap();
        fs::write(human.join("seq/1.seq"), seq).unwrap();
        fs::write(human.join("genes/1.json"), serde_json::to_vec(&json!([gene])).unwrap()).unwrap();
        for (who, _) in WHO {
            let mut c = Chrom::new(seq.len() as u32);
            for &(s, e) in read {
                for p in s..e {
                    c.set_read(p);
                }
            }
            c.sites = sites.to_vec();
            c.finish();
            let d = dir.join(format!("build/v0/archaic/letters/{who}"));
            fs::create_dir_all(&d).unwrap();
            fs::write(d.join("1.arc"), c.bytes()).unwrap();
        }
    }

    /// A gene on the plus strand reading ATG AAA TAA: start, Lys, stop.
    fn gene(cds: Value) -> Value {
        json!({"n": "TEST1", "d": "a made-up gene", "s": 2, "e": 13, "st": 1, "b": "protein_coding",
               "tx": {"id": "NM_test.1", "ex": [[2, 14]], "cds": cds}})
    }

    fn run_in(dir: &Path, name: &str) -> io::Result<Value> {
        run(&Options { gene: name.into() }, dir, &mut Vec::new())?;
        let f = dir.join(format!("build/v0/reading/{name}.json"));
        Ok(serde_json::from_slice(&fs::read(f)?).unwrap())
    }

    #[test]
    fn reads_a_gene_in_every_genome() {
        let dir = tempdir();
        //            0123456789...
        let seq = b"TTATGAAATAACC";
        // the archaics read all but position 6, and carry G/G where the reference has A at position 5
        setup(&dir, seq, gene(json!([[2, 11]])), &[(0, 6), (7, 13)], &[(5, crate::archaic_letters::copies(b'G', b'G').unwrap())]);
        let doc = run_in(&dir, "TEST1").unwrap();
        assert_eq!(doc["gene"]["chrom"], "1", "found on chromosome 1");
        assert_eq!(doc["gene"]["strand"], 1);
        assert_eq!(doc["gene"]["table"], 1, "the standard genetic code unless the gene says otherwise");
        assert_eq!(doc["gene"]["cds"], json!([[0, 9]]), "coordinates counted from the start of the gene");
        let g = doc["genomes"].as_array().unwrap();
        assert_eq!(g.len(), 3, "the reference and both archaic genomes");
        assert_eq!(g[0]["dna"], "ATGAAATAACC", "the reference's own letters, from the start of the gene");
        assert_eq!(g[0]["unread"], 0);
        assert_eq!(g[1]["id"], "neandertal");
        assert_eq!(g[1]["dna"], "ATGGNATAACC", "its own G where the reference has A, and N where it was not read");
        assert_eq!(g[1]["unread"], 1);
        assert_eq!(doc["reference"], "GRCh38");
        assert!(!doc["provenance"]["inputs"].as_array().unwrap().is_empty(), "every input file is recorded");
        let idx: Value = serde_json::from_slice(&fs::read(dir.join("build/v0/reading/index.json")).unwrap()).unwrap();
        assert_eq!(idx["genes"], json!(["TEST1"]), "the genes built are listed for the site");
    }

    #[test]
    fn two_different_copies_are_written_n_and_listed() {
        let dir = tempdir();
        setup(&dir, b"TTATGAAATAACC", gene(json!([[2, 11]])), &[(0, 13)], &[(4, crate::archaic_letters::copies(b'C', b'T').unwrap())]);
        let doc = run_in(&dir, "TEST1").unwrap();
        let g = &doc["genomes"][1];
        assert_eq!(g["dna"], "ATNAAATAACC", "a letter whose two copies differ is not read as one letter");
        assert_eq!(g["two"], json!([{"at": 2, "copies": "C/T"}]), "but it is reported, not dropped");
        assert_eq!(g["unread"], 1);
    }

    #[test]
    fn finds_a_gene_whatever_the_case() {
        let dir = tempdir();
        setup(&dir, b"TTATGAAATAACC", gene(json!([[2, 11]])), &[(0, 13)], &[]);
        assert_eq!(find(&dir, "test1").unwrap().0, "1");
        let e = find(&dir, "NOSUCH").unwrap_err();
        assert!(e.to_string().contains("no gene called"), "{e}");
    }

    #[test]
    fn refuses_a_gene_it_cannot_read() {
        let dir = tempdir();
        setup(&dir, b"TTATGAAATAACC", gene(json!([])), &[(0, 13)], &[]);
        let e = run(&Options { gene: "TEST1".into() }, &dir, &mut Vec::new()).unwrap_err();
        assert!(e.to_string().contains("no coding stretch"), "{e}");

        let dir = tempdir();
        let long = json!({"n": "BIG", "d": "", "s": 0, "e": MAX_SPAN + 1, "st": 1, "tx": {"cds": [[0, 9]]}});
        setup(&dir, b"TTATGAAATAACC", long, &[(0, 13)], &[]);
        let e = run(&Options { gene: "BIG".into() }, &dir, &mut Vec::new()).unwrap_err();
        assert!(e.to_string().contains("sends the whole gene to the browser"), "{e}");

        let dir = tempdir();
        let empty = json!({"n": "FLAT", "d": "", "s": 5, "e": 5, "st": 1, "tx": {"cds": [[5, 5]]}});
        setup(&dir, b"TTATGAAATAACC", empty, &[(0, 13)], &[]);
        let e = run(&Options { gene: "FLAT".into() }, &dir, &mut Vec::new()).unwrap_err();
        assert!(e.to_string().contains("no length"), "{e}");

        let dir = tempdir();
        let notx = json!({"n": "BARE", "d": "", "s": 2, "e": 9, "st": 1});
        setup(&dir, b"TTATGAAATAACC", notx, &[(0, 13)], &[]);
        let e = run(&Options { gene: "BARE".into() }, &dir, &mut Vec::new()).unwrap_err();
        assert!(e.to_string().contains("no transcript"), "{e}");
    }

    #[test]
    fn the_default_gene_is_one_the_site_talks_about() {
        assert_eq!(Options::default().gene, "TAS2R38");
    }

    fn tempdir() -> PathBuf {
        let d = std::env::temp_dir().join(format!("evo-reading-{}-{:?}", std::process::id(), std::thread::current().id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }
}
