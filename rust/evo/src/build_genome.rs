//! One NCBI RefSeq assembly into the files the explorer reads: `evo build genome [SLUG...] [--search-only]`.
//!
//! Input  <data>/raw/ncbi/<assembly>/<assembly>{_assembly_report.txt, _genomic.fna.gz, _genomic.gff.gz, _protein.faa.gz}
//! Output <data>/build/v0/<slug>/meta.json           the organism, and a summary of each chromosome
//!                               seq/<chrom>.seq      one byte a letter, upper case (`evo build letters` packs them)
//!                               genes/<chrom>.json   genes, with one transcript each
//!                               search/              the gene search index, in small files (see `search_index`)
//!        <data>/build/v0/catalog.json                the organisms built
//!
//! Coordinates in every output file are 0-based and half-open, [start, end).
//!
//! Each gene gets ONE representative transcript: the MANE Select one where NCBI tags one (human); in a close relative
//! of an organism already built (its "guide"), the one whose coding length is nearest the guide's gene of the same
//! name; otherwise the one with the longest coding sequence. As a self-check every representative coding sequence is
//! translated and compared with NCBI's own protein record; the match rate goes in meta.json.

use crate::genetics::{revcomp, translate};
use crate::vcf::Input;
use crate::{letters, provenance};
use serde_json::{json, Map, Value};
use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::fs::{self, File};
use std::io::{self, BufWriter, Read, Write};
use std::path::{Path, PathBuf};

/// Gene-density bins per chromosome, for the overview.
const BINS: usize = 240;
/// Genes per name file of the search index.
const SEARCH_ROWS: usize = 512;
/// Roughly this many gene numbers per word file of the search index.
const SEARCH_POSTINGS: usize = 4096;

/// An organism to build. Display text is hand-written and needs expert review before public use.
pub struct Organism {
    pub slug: &'static str,
    order: u32,
    dir: &'static str,
    common: &'static str,
    kind: &'static str,
    blurb: &'static str,
    /// An organism built before this one whose gene lengths guide the choice of transcript.
    guide: Option<&'static str>,
    /// Molecules the RefSeq assembly lists but leaves out of its files (no RefSeq accession), each taken from a single
    /// NCBI record instead: (its name in the assembly report, that record's accession). The record's letters,
    /// annotation and proteins are in <assembly>/extra/, fetched by scripts/fetch_ncbi_records.sh.
    extra: &'static [(&'static str, &'static str)],
}

pub const ORGANISMS: [Organism; 10] = [
    Organism {
        slug: "ecoli",
        order: 1,
        dir: "GCF_000005845.2_ASM584v2",
        common: "E. coli",
        kind: "Bacterium",
        blurb: "A gut bacterium, and the most studied cell on Earth. One circular chromosome, no nucleus.",
        guide: None,
        extra: &[],
    },
    Organism {
        slug: "yeast",
        order: 2,
        dir: "GCF_000146045.2_R64",
        common: "Baker's yeast",
        kind: "Fungus",
        blurb: "The single-celled fungus behind bread and beer. Its cells have a nucleus, like yours.",
        guide: None,
        extra: &[],
    },
    Organism {
        slug: "arabidopsis",
        order: 3,
        dir: "GCF_000001735.4_TAIR10.1",
        common: "Thale cress",
        kind: "Plant",
        blurb: "A small roadside weed that became the standard plant of genetics.",
        guide: None,
        extra: &[],
    },
    Organism {
        slug: "fly",
        order: 4,
        dir: "GCF_000001215.4_Release_6_plus_ISO1_MT",
        common: "Fruit fly",
        kind: "Insect",
        blurb: "The fly that taught us how genes are inherited and how bodies are built.",
        guide: None,
        extra: &[],
    },
    Organism {
        slug: "fireant",
        order: 5,
        dir: "GCF_016802725.1_UNIL_Sinv_3.0",
        common: "Fire ant",
        kind: "Insect",
        blurb: "A stinging ant that lives in colonies of hundreds of thousands. Males grow from unfertilised eggs, so they carry one set of chromosomes instead of two. Its mitochondrial DNA comes from a separate study of another fire ant, as this genome assembly leaves it out.",
        guide: None,
        extra: &[("MT", "NC_014672.1")],
    },
    Organism {
        slug: "honeybee",
        order: 6,
        dir: "GCF_003254395.2_Amel_HAv3.1",
        common: "Honey bee",
        kind: "Insect",
        blurb: "The bee that makes honey. A worker and a queen can have the same genes: what they are fed as larvae decides which one they become.",
        guide: None,
        extra: &[],
    },
    Organism {
        slug: "monarch",
        order: 7,
        dir: "GCF_018135715.1_MEX_DaPlex",
        common: "Monarch butterfly",
        kind: "Insect",
        blurb: "The orange butterfly that migrates thousands of kilometres between Canada and Mexico. It has 30 chromosomes. This assembly has 23 of them whole; each of the other 7 is known only as two or three pieces in an order not yet worked out, shown here end to end. A few small pieces, about 3% of its DNA, are not yet placed on any chromosome and are not shown.",
        guide: None,
        extra: &[],
    },
    Organism {
        slug: "housespider",
        order: 8,
        dir: "GCF_982258835.1_Ptep-v5.0",
        common: "House spider",
        kind: "Spider",
        blurb: "The common house spider. Not an insect: spiders split from insects more than 500 million years ago, and its genome is about six times the size of the fruit fly's. Its mitochondrial DNA is shown letter by letter, but its genes have not yet been marked on it.",
        guide: None,
        extra: &[("MT", "OZ417771.1")],
    },
    Organism {
        slug: "bonobo",
        order: 9,
        dir: "GCF_029289425.2_NHGRI_mPanPan1-v2.1_pri",
        common: "Bonobo",
        kind: "Great ape",
        blurb: "With chimpanzees, our closest living relative.",
        guide: Some("human"),
        extra: &[],
    },
    Organism {
        slug: "human",
        order: 10,
        dir: "GCF_000001405.40_GRCh38.p14",
        common: "Human",
        kind: "Great ape",
        blurb: "The human reference genome: a mosaic of several people, not any one person.",
        guide: None,
        extra: &[],
    },
];

fn bad(msg: impl Into<String>) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, msg.into())
}

fn log(out: &mut impl Write, msg: &str) -> io::Result<()> {
    writeln!(out, "{} {msg}", &provenance::utc_now()[11..19])
}

/// A whole number with thousands separators: 3,099,734,149.
fn thousands(n: u64) -> String {
    let digits = n.to_string();
    let mut out = String::new();
    for (i, ch) in digits.chars().enumerate() {
        if i > 0 && (digits.len() - i).is_multiple_of(3) {
            out.push(',');
        }
        out.push(ch);
    }
    out
}

// ----- the search index -----

/// One gene in the search index: name, chromosome, start, end, description (first 80 characters), biotype.
#[derive(Clone, Debug, PartialEq)]
pub struct SearchRow {
    pub name: String,
    pub chrom: String,
    pub start: i64,
    pub end: i64,
    pub description: String,
    pub biotype: String,
}

impl SearchRow {
    fn json(&self) -> Value {
        json!([self.name, self.chrom, self.start, self.end, self.description, self.biotype])
    }
}

/// Search rows from JSON: [[name, chromosome, start, end, description, biotype], ...].
pub fn search_rows(text: &str) -> io::Result<Vec<SearchRow>> {
    let v: Value = serde_json::from_str(text).map_err(|e| bad(format!("search rows: {e}")))?;
    let wrong = || bad("search rows: expected [[name, chromosome, start, end, description, biotype], ...]");
    v.as_array()
        .ok_or_else(wrong)?
        .iter()
        .map(|r| match r.as_array().map(Vec::as_slice) {
            Some([n, c, s, e, d, b]) => Ok(SearchRow {
                name: n.as_str().ok_or_else(wrong)?.into(),
                chrom: c.as_str().ok_or_else(wrong)?.into(),
                start: s.as_i64().ok_or_else(wrong)?,
                end: e.as_i64().ok_or_else(wrong)?,
                description: d.as_str().ok_or_else(wrong)?.into(),
                biotype: b.as_str().ok_or_else(wrong)?.into(),
            }),
            _ => Err(wrong()),
        })
        .collect()
}

/// The words a description is found by: runs of a-z and 0-9 in its lower-case form, longer than one character.
/// web/src/search.ts splits what is typed the same way.
pub fn search_words(text: &str) -> Vec<String> {
    let lower = text.to_lowercase();
    lower.split(|c: char| !(c.is_ascii_lowercase() || c.is_ascii_digit())).filter(|w| w.len() > 1).map(String::from).collect()
}

/// The gene list split into small files, so the browser fetches a few kilobytes per search rather than the whole list.
/// Returns {relative path: JSON value}:
///   n/<i>.json   `rows` genes each, sorted by lower-case name. A gene's number is its place in that order, so gene k
///                is row k % rows of file k / rows.
///   w/<i>.json   [[word, [gene numbers, ascending]], ...] sorted by word: which genes have the word in their
///                description; a file is closed once it holds `postings` gene numbers.
///   index.json   the first name and first word of every file, so the right file is found by binary search.
pub fn search_index(rows: &[SearchRow], per_file: usize, postings: usize) -> BTreeMap<String, Value> {
    let mut rows: Vec<&SearchRow> = rows.iter().collect();
    rows.sort_by_cached_key(|r| r.name.to_lowercase());
    let mut files = BTreeMap::new();
    let mut names = Vec::new();
    for chunk in rows.chunks(per_file) {
        files.insert(format!("n/{}.json", names.len()), Value::Array(chunk.iter().map(|r| r.json()).collect()));
        names.push(chunk[0].name.to_lowercase());
    }
    let mut by_word: BTreeMap<String, Vec<usize>> = BTreeMap::new();
    for (k, r) in rows.iter().enumerate() {
        let words: BTreeSet<String> = search_words(&r.description).into_iter().collect();
        for w in words {
            by_word.entry(w).or_default().push(k);
        }
    }
    let (mut words, mut group, mut held) = (Vec::new(), Vec::new(), 0);
    for (w, genes) in by_word {
        held += genes.len();
        group.push((w, genes));
        if held >= postings {
            words.push(group[0].0.clone());
            files.insert(format!("w/{}.json", words.len() - 1), json!(std::mem::take(&mut group)));
            held = 0;
        }
    }
    if !group.is_empty() {
        words.push(group[0].0.clone());
        files.insert(format!("w/{}.json", words.len() - 1), json!(group));
    }
    files.insert("index.json".into(), json!({"version": 1, "genes": rows.len(), "rows": per_file, "names": names, "words": words}));
    files
}

/// Writes the search index under <out>/search/, index.json last, so a reader never sees it before its files.
/// Returns how many files were written.
fn write_search(out: &Path, rows: &[SearchRow]) -> io::Result<usize> {
    let files = search_index(rows, SEARCH_ROWS, SEARCH_POSTINGS);
    let dir = out.join("search");
    for sub in ["n", "w"] {
        fs::create_dir_all(dir.join(sub))?;
    }
    for (rel, v) in files.iter().filter(|(rel, _)| *rel != "index.json") {
        fs::write(dir.join(rel), v.to_string())?;
    }
    fs::write(dir.join("index.json"), files["index.json"].to_string())?;
    Ok(files.len())
}

fn first_80(s: &str) -> String {
    s.chars().take(80).collect()
}

fn read_json(path: &Path) -> io::Result<Value> {
    serde_json::from_str(&fs::read_to_string(path)?).map_err(|e| bad(format!("{}: {e}", path.display())))
}

/// The search row of a gene as genes/<chrom>.json holds it.
fn search_row(g: &Value, chrom: &str) -> SearchRow {
    let s = |k: &str| g[k].as_str().unwrap_or("").to_string();
    SearchRow {
        name: s("n"),
        chrom: chrom.into(),
        start: g["s"].as_i64().unwrap_or(0),
        end: g["e"].as_i64().unwrap_or(0),
        description: first_80(g["d"].as_str().unwrap_or("")),
        biotype: s("b"),
    }
}

/// Rebuilds the search index of an organism already built, from its genes/ files.
fn search_only(slug: &str, data: &Path, out: &mut impl Write) -> io::Result<()> {
    let dir = data.join("build/v0").join(slug);
    let meta = read_json(&dir.join("meta.json"))?;
    let mut rows = Vec::new();
    for c in meta["chromosomes"].as_array().into_iter().flatten() {
        let name = c["name"].as_str().unwrap_or("");
        let genes = read_json(&dir.join("genes").join(format!("{name}.json")))?;
        rows.extend(genes.as_array().into_iter().flatten().map(|g| search_row(g, name)));
    }
    let n = write_search(&dir, &rows)?;
    log(out, &format!("== {slug}: search index for {} genes in {n} files", thousands(rows.len() as u64)))
}

// ----- reading NCBI's files -----

/// The one file in `dir` named after the folder, with this suffix.
fn find(dir: &Path, suffix: &str) -> io::Result<PathBuf> {
    let want = format!("{}{suffix}", dir.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default());
    let path = dir.join(&want);
    if path.is_file() {
        Ok(path)
    } else {
        Err(io::Error::new(io::ErrorKind::NotFound, format!("expected one *{suffix} in {}, found none", dir.display())))
    }
}

/// A sequence the assembly report lists as an assembled molecule.
#[derive(Clone, Debug, PartialEq)]
struct Chrom {
    name: String,
    acc: String,
    kind: String,
    length: u64,
    /// The molecule's shape, from the annotation, for the 3D overview: is it a circle, and where is its centromere.
    circular: bool,
    cen: Option<[i64; 2]>,
    /// A chromosome the assembly has only as pieces whose order is unknown (the report's unlocalized scaffolds):
    /// each piece's accession, where it starts here, and its length. They are laid end to end in the report's order,
    /// GAP unknown letters apart. Empty for a chromosome assembled in one piece.
    pieces: Vec<(String, u64, u64)>,
}

/// Unknown letters between the pieces of a chromosome assembled only in pieces (NCBI's size for a gap of unknown
/// length).
const GAP: u64 = 100;

/// The report's header fields, and its assembled molecules in order.
/// `extra` names molecules to keep although they have no RefSeq accession, and the accession to use for each.
fn read_report(path: &Path, extra: &[(&str, &str)]) -> io::Result<(HashMap<String, String>, Vec<Chrom>)> {
    let text = fs::read_to_string(path).map_err(|e| io::Error::new(e.kind(), format!("{}: {e}", path.display())))?;
    let (mut header, mut chroms) = (HashMap::new(), Vec::new());
    let mut loose: Vec<(String, String, u64)> = Vec::new(); // unlocalized pieces: (chromosome, accession, length)
    for line in text.lines() {
        if let Some(rest) = line.strip_prefix('#') {
            if let Some((k, v)) = rest.split_once(':') {
                header.insert(k.trim().to_string(), v.trim().to_string());
            }
            continue;
        }
        if line.trim().is_empty() {
            continue;
        }
        let c: Vec<&str> = line.split('\t').collect();
        let col = |i: usize| c.get(i).copied().unwrap_or("");
        let stand_in = extra.iter().find(|e| e.0 == col(2) && col(1) == "assembled-molecule").map(|e| e.1);
        if (col(6) == "na" || col(6).is_empty()) && stand_in.is_none() {
            continue;
        }
        if col(1) == "unlocalized-scaffold" && col(3) == "Chromosome" && c.len() >= 9 {
            let length = c[8].trim().parse().map_err(|_| bad(format!("{}: length {:?}", path.display(), c[8])))?;
            loose.push((c[2].to_string(), c[6].to_string(), length));
            continue;
        }
        if col(1) != "assembled-molecule" {
            continue;
        }
        if c.len() < 9 {
            return Err(bad(format!("{}: a row with {} columns", path.display(), c.len())));
        }
        // a linkage group in a chromosome-level assembly is a chromosome (the honey bee's are named LG1 to LG16)
        let kind = if c[3] == "Linkage Group" { "Chromosome" } else { c[3] };
        let name = match c[2] {
            "na" | "" if c[3] == "Chromosome" => "chromosome", // E. coli: the one chromosome has no assigned name
            "na" | "" => c[0],
            n => n,
        };
        let length = c[8].trim().parse().map_err(|_| bad(format!("{}: length {:?}", path.display(), c[8])))?;
        let acc = if matches!(c[6], "na" | "") { stand_in.unwrap_or_default() } else { c[6] };
        chroms.push(Chrom {
            name: name.into(),
            acc: acc.into(),
            kind: kind.into(),
            length,
            circular: false,
            cen: None,
            pieces: Vec::new(),
        });
    }
    // a chromosome with no assembled molecule, only unlocalized pieces (seven of the monarch's thirty), is shown as its
    // pieces laid end to end; pieces of a chromosome that was assembled are left out, as their place in it is unknown
    let mut added = false;
    for (name, acc, length) in loose {
        if chroms.iter().any(|c| c.name == name && c.pieces.is_empty()) {
            continue;
        }
        let c = match chroms.iter_mut().find(|c| c.name == name) {
            Some(c) => c,
            None => {
                added = true;
                chroms.push(Chrom {
                    name,
                    acc: String::new(),
                    kind: "Chromosome".into(),
                    length: 0,
                    circular: false,
                    cen: None,
                    pieces: Vec::new(),
                });
                chroms.last_mut().unwrap()
            }
        };
        let at = if c.pieces.is_empty() { 0 } else { c.length + GAP };
        c.acc = if c.acc.is_empty() { acc.clone() } else { format!("{}+{acc}", c.acc) };
        c.pieces.push((acc, at, length));
        c.length = at + length;
    }
    if added {
        // numbered chromosomes in number order, then the others (X, Z, ...) and the organelles as the report had them
        let key = |c: &Chrom| match (c.kind.as_str(), c.name.parse::<u64>()) {
            ("Chromosome", Ok(n)) => (0, n),
            ("Chromosome", Err(_)) => (1, 0),
            _ => (2, 0),
        };
        chroms.sort_by_key(key); // stable: equal keys keep the report's order
    }
    Ok((header, chroms))
}

/// The file's letter count, from a .seq2 header, or None.
fn packed_length(path: &Path) -> Option<u64> {
    let mut head = [0u8; 12];
    File::open(path).ok()?.read_exact(&mut head).ok()?;
    (&head[..8] == letters::MAGIC).then(|| u32::from_le_bytes(head[8..12].try_into().unwrap()) as u64)
}

/// Whether every chromosome's letters are already there at the right length: a .seq, or a .seq2 where the .seq has
/// been removed.
fn sequences_built(chroms: &[Chrom], seqdir: &Path) -> bool {
    chroms.iter().all(|c| {
        let one = seqdir.join(format!("{}.seq", c.name));
        match fs::metadata(&one) {
            Ok(m) => m.len() == c.length,
            Err(_) => packed_length(&seqdir.join(format!("{}.seq2", c.name))) == Some(c.length),
        }
    })
}

/// A sequence being written to <name>.seq.tmp.
struct Writing {
    chrom: Chrom,
    file: BufWriter<File>,
    written: u64,
    tmp: PathBuf,
    path: PathBuf,
}

impl Writing {
    /// Closes the file and checks its length, removing it if wrong. It keeps its temporary name until `place`.
    fn close(self) -> io::Result<(PathBuf, PathBuf, Chrom, u64)> {
        let Writing { chrom, file, written, tmp, path } = self;
        file.into_inner().map_err(io::IntoInnerError::into_error)?.sync_all()?;
        if written != chrom.length {
            fs::remove_file(&tmp)?;
            return Err(bad(format!("sequence {} has {written} letters; the assembly report says {}", chrom.name, chrom.length)));
        }
        Ok((tmp, path, chrom, written))
    }
}

/// Reads the FASTA once and writes each wanted sequence as upper-case bytes. A sequence takes its final name only
/// once its length is checked, and the last one only once the whole file was decompressed without error.
fn write_sequences(fna: &Path, chroms: &[Chrom], seqdir: &Path, out: &mut impl Write) -> io::Result<()> {
    fs::create_dir_all(seqdir)?;
    let by_acc: HashMap<&str, &Chrom> = chroms.iter().filter(|c| c.pieces.is_empty()).map(|c| (c.acc.as_str(), c)).collect();
    // the pieces of a chromosome assembled only in pieces are kept in memory (they are small) and joined at the end
    let piece_of: HashMap<&str, (usize, usize)> =
        chroms.iter().enumerate().flat_map(|(i, c)| c.pieces.iter().enumerate().map(move |(j, p)| (p.0.as_str(), (i, j)))).collect();
    let mut got: HashMap<(usize, usize), Vec<u8>> = HashMap::new();
    let mut piece: Option<((usize, usize), Vec<u8>)> = None;
    let mut input = Input::open(&fna.to_string_lossy())?;
    let mut current: Option<Writing> = None;
    let mut line = Vec::new();
    let result = (|| -> io::Result<()> {
        while input.line(&mut line)? {
            if let Some(rest) = line.strip_prefix(b">") {
                if let Some(w) = current.take() {
                    let (tmp, path, chrom, n) = w.close()?;
                    fs::rename(tmp, path)?;
                    log(out, &format!("   seq {} {} bp", chrom.name, thousands(n)))?;
                }
                if let Some((at, letters)) = piece.take() {
                    got.insert(at, letters);
                }
                let acc = rest.split(|b| b.is_ascii_whitespace()).next().unwrap_or_default();
                if let Some(&at) = piece_of.get(String::from_utf8_lossy(acc).as_ref()) {
                    piece = Some((at, Vec::new()));
                } else if let Some(&c) = by_acc.get(String::from_utf8_lossy(acc).as_ref()) {
                    let path = seqdir.join(format!("{}.seq", c.name));
                    let tmp = seqdir.join(format!("{}.seq.tmp", c.name));
                    let file = BufWriter::with_capacity(1 << 20, File::create(&tmp)?);
                    current = Some(Writing { chrom: c.clone(), file, written: 0, tmp, path });
                }
            } else if let Some(w) = current.as_mut() {
                let letters = line.trim_ascii_end().to_ascii_uppercase();
                w.file.write_all(&letters)?;
                w.written += letters.len() as u64;
            } else if let Some((_, letters)) = piece.as_mut() {
                letters.extend(line.trim_ascii_end().to_ascii_uppercase());
            }
        }
        if let Some((at, letters)) = piece.take() {
            got.insert(at, letters);
        }
        Ok(())
    })();
    let last = match (result, current.take()) {
        (Err(e), Some(w)) => {
            drop(w.file);
            let _ = fs::remove_file(&w.tmp);
            return Err(e);
        }
        (Err(e), None) => return Err(e),
        (Ok(()), w) => w.map(Writing::close).transpose()?,
    };
    if let Err(e) = input.finish() {
        if let Some((tmp, ..)) = &last {
            fs::remove_file(tmp)?;
        }
        return Err(e);
    }
    if let Some((tmp, path, chrom, n)) = last {
        fs::rename(tmp, path)?;
        log(out, &format!("   seq {} {} bp", chrom.name, thousands(n)))?;
    }
    for (i, c) in chroms.iter().enumerate().filter(|(_, c)| !c.pieces.is_empty()) {
        let mut joined = Vec::with_capacity(c.length as usize);
        for (j, (acc, at, length)) in c.pieces.iter().enumerate() {
            let letters = got.remove(&(i, j)).ok_or_else(|| bad(format!("sequence {acc} (a piece of {}) is not in the FASTA", c.name)))?;
            if letters.len() as u64 != *length {
                return Err(bad(format!("sequence {acc} has {} letters; the assembly report says {length}", letters.len())));
            }
            joined.resize(*at as usize, b'N');
            joined.extend(letters);
        }
        let tmp = seqdir.join(format!("{}.seq.tmp", c.name));
        fs::write(&tmp, &joined)?;
        fs::rename(&tmp, seqdir.join(format!("{}.seq", c.name)))?;
        log(out, &format!("   seq {} {} bp, from {} pieces", c.name, thousands(joined.len() as u64), c.pieces.len()))?;
    }
    Ok(())
}

/// %XX escapes decoded, as Python's urllib.parse.unquote does: within each run of ASCII characters the escapes become
/// bytes, read as UTF-8 (a bad sequence becoming U+FFFD); an escape that is not two hex digits stays as it is.
fn unquote(s: &str) -> String {
    if !s.contains('%') {
        return s.to_string();
    }
    let mut out = String::new();
    let mut run: Vec<u8> = Vec::new();
    let flush = |run: &mut Vec<u8>, out: &mut String| {
        out.push_str(&String::from_utf8_lossy(run));
        run.clear();
    };
    let b = s.as_bytes();
    let mut i = 0;
    while i < b.len() {
        if !b[i].is_ascii() {
            flush(&mut run, &mut out);
            let ch = s[i..].chars().next().unwrap();
            out.push(ch);
            i += ch.len_utf8();
        } else if b[i] == b'%' && i + 2 < b.len() && b[i + 1].is_ascii_hexdigit() && b[i + 2].is_ascii_hexdigit() {
            run.push(u8::from_str_radix(&s[i + 1..i + 3], 16).unwrap());
            i += 3;
        } else {
            run.push(b[i]);
            i += 1;
        }
    }
    flush(&mut run, &mut out);
    out
}

/// GFF3 attributes, unescaped. A part without "=" is dropped; a repeated key keeps its last value.
fn parse_attrs(s: &str) -> HashMap<&str, String> {
    s.split(';').filter_map(|part| part.split_once('=')).map(|(k, v)| (k, unquote(v))).collect()
}

/// A transcript as the annotation describes it.
struct Tx {
    id: String,
    mane: bool,
    ex: Vec<(i64, i64)>,
    cds: Vec<(i64, i64)>,
    pid: String,
    tt: i64,
    x: bool,
    d: String,
}

impl Tx {
    fn new(id: String, mane: bool, d: String) -> Tx {
        Tx { id, mane, ex: Vec::new(), cds: Vec::new(), pid: String::new(), tt: 1, x: false, d }
    }
}

/// A gene as the annotation describes it, with its transcripts (indexes into the transcript list).
struct Gene {
    chrom: String,
    id: String,
    n: Option<String>,
    lt: String,
    d: String,
    b: String,
    s: i64,
    e: i64,
    st: i64,
    txs: Vec<usize>,
}

fn span(segs: &[(i64, i64)]) -> i64 {
    segs.iter().map(|(s, e)| e - s).sum()
}

/// The coding length of each gene's MANE transcript in an organism already built.
fn guide_lengths(slug: &str, data: &Path) -> io::Result<HashMap<String, i64>> {
    let dir = data.join("build/v0").join(slug).join("genes");
    let listing = fs::read_dir(&dir)
        .map_err(|e| io::Error::new(e.kind(), format!("{}: {e} (build {slug} first: it guides this one)", dir.display())))?;
    let mut files: Vec<PathBuf> = listing.map(|e| Ok(e?.path())).collect::<io::Result<_>>()?;
    files.sort();
    let mut out = HashMap::new();
    for f in files {
        for g in read_json(&f)?.as_array().into_iter().flatten() {
            let cds = g["tx"]["cds"].as_array().filter(|c| !c.is_empty());
            if let (Some(cds), Some(n), true) = (cds, g["n"].as_str(), g["tx"]["mane"].as_i64().is_some_and(|m| m != 0)) {
                out.insert(n.to_string(), cds.iter().map(|r| r[1].as_i64().unwrap_or(0) - r[0].as_i64().unwrap_or(0)).sum());
            }
        }
    }
    Ok(out)
}

/// A map that keeps keys in the order first seen, and a key set again keeps its place (as a Python dict does).
struct Ordered<T> {
    items: Vec<T>,
    at: HashMap<Option<String>, usize>,
}

impl<T> Ordered<T> {
    fn set(&mut self, key: Option<String>, v: T) -> usize {
        match self.at.get(&key) {
            Some(&i) => {
                self.items[i] = v;
                i
            }
            None => {
                self.items.push(v);
                self.at.insert(key, self.items.len() - 1);
                self.items.len() - 1
            }
        }
    }
    fn get(&self, key: &Option<String>) -> Option<usize> {
        self.at.get(key).copied()
    }
}

/// {chromosome name: [gene, ...]}, each gene with one representative transcript, sorted by start then end. Also marks
/// each chromosome the annotation says is circular, and where its centromere is (the last "centromere" row).
///
/// The choice: the MANE Select transcript; else, if `guide` knows a gene of the same name in a close relative, the
/// coding transcript whose coding length is nearest it (this avoids long read-through transcripts); else the longest
/// coding sequence. Ties go to the transcript listed first.
fn read_gff(gff: &Path, chroms: &mut [Chrom], guide: Option<&HashMap<String, i64>>) -> io::Result<BTreeMap<String, Vec<Value>>> {
    // each accession's chromosome, and where in it the accession starts (not at 0 for a piece of a pieced chromosome)
    let name_of: HashMap<String, (String, usize, i64)> = chroms
        .iter()
        .enumerate()
        .flat_map(|(i, c)| {
            let whole = c.pieces.is_empty().then(|| (c.acc.clone(), (c.name.clone(), i, 0)));
            whole.into_iter().chain(c.pieces.iter().map(move |p| (p.0.clone(), (c.name.clone(), i, p.1 as i64))))
        })
        .collect();
    let mut genes: Ordered<Gene> = Ordered { items: Vec::new(), at: HashMap::new() };
    let mut txs: Vec<Tx> = Vec::new();
    let mut tx_of: HashMap<Option<String>, usize> = HashMap::new();
    let mut input = Input::open(&gff.to_string_lossy())?;
    let mut raw = Vec::new();
    let number = |s: &str| s.trim().parse::<i64>().map_err(|_| bad(format!("{}: {s:?} is not a number", gff.display())));
    while input.line(&mut raw)? {
        if raw.first() == Some(&b'#') {
            continue;
        }
        let line = std::str::from_utf8(&raw).map_err(|_| bad(format!("{}: not UTF-8", gff.display())))?;
        let c: Vec<&str> = line.split('\t').collect();
        let Some((chrom_name, at, offset)) = (if c.len() < 9 { None } else { name_of.get(c[0]) }) else { continue };
        let (ftype, start, end) = (c[2], number(c[3])? - 1 + offset, number(c[4])? + offset);
        match ftype {
            "region" => {
                if *offset == 0 && chroms[*at].pieces.len() < 2 && c[8].contains("Is_circular=true") {
                    chroms[*at].circular = true;
                }
                continue;
            }
            "centromere" => {
                chroms[*at].cen = Some([start, end]);
                continue;
            }
            "cDNA_match" | "match" => continue,
            _ => {}
        }
        let a = parse_attrs(c[8]);
        let get = |k: &str| a.get(k).cloned();
        let (fid, parent) = (get("ID"), get("Parent"));
        match ftype {
            "gene" | "pseudogene" => {
                let dbxref = get("Dbxref").unwrap_or_default();
                let gid = dbxref.split(',').find(|x| x.starts_with("GeneID:")).map_or("", |x| x.split(':').nth(1).unwrap_or(""));
                let nonempty = |k: &str| a.get(k).filter(|v| !v.is_empty()).cloned();
                let gene = Gene {
                    chrom: chrom_name.clone(),
                    id: gid.to_string(),
                    n: nonempty("Name").or_else(|| nonempty("gene")).or_else(|| nonempty("locus_tag")).or_else(|| fid.clone()),
                    lt: get("locus_tag").unwrap_or_default(),
                    d: get("description").unwrap_or_default(),
                    b: nonempty("gene_biotype").unwrap_or_else(|| if ftype == "pseudogene" { "pseudogene" } else { "other" }.into()),
                    s: start,
                    e: end,
                    st: if c[6] == "+" { 1 } else { -1 },
                    txs: Vec::new(),
                };
                genes.set(fid, gene);
            }
            "exon" | "CDS" => {
                let mut tx = tx_of.get(&parent).copied();
                if tx.is_none() {
                    if let Some(g) = genes.get(&parent) {
                        // bacteria: the CDS hangs straight off the gene
                        txs.push(Tx::new(String::new(), false, String::new()));
                        tx = Some(txs.len() - 1);
                        tx_of.insert(parent.clone(), txs.len() - 1);
                        genes.items[g].txs.push(txs.len() - 1);
                    }
                }
                let Some(t) = tx else { continue };
                let t = &mut txs[t];
                if ftype == "exon" {
                    t.ex.push((start, end));
                } else {
                    t.cds.push((start, end));
                    if t.pid.is_empty() {
                        t.pid = get("protein_id").unwrap_or_default();
                    }
                    if t.d.is_empty() {
                        t.d = get("product").unwrap_or_default();
                    }
                    if let Some(tt) = a.get("transl_table") {
                        t.tt = number(tt)?;
                    }
                    if a.contains_key("exception") || a.contains_key("transl_except") || a.get("partial").is_some_and(|p| p == "true") {
                        t.x = true;
                    }
                }
            }
            _ => {
                // mRNA, lnc_RNA, tRNA, gene segments, ...
                if let Some(g) = genes.get(&parent) {
                    let mane = a.get("tag").is_some_and(|t| t.contains("MANE Select"));
                    txs.push(Tx::new(get("transcript_id").unwrap_or_default(), mane, get("product").unwrap_or_default()));
                    tx_of.insert(fid, txs.len() - 1);
                    genes.items[g].txs.push(txs.len() - 1);
                }
            }
        }
    }
    input.finish()?;

    let mut out: BTreeMap<String, Vec<Value>> = BTreeMap::new();
    for g in genes.items {
        let cands: Vec<&Tx> = g.txs.iter().map(|&i| &txs[i]).collect();
        let mut gene = Map::new();
        gene.insert("id".into(), json!(g.id));
        gene.insert("n".into(), json!(g.n));
        gene.insert("lt".into(), json!(g.lt));
        gene.insert("b".into(), json!(g.b));
        gene.insert("s".into(), json!(g.s));
        gene.insert("e".into(), json!(g.e));
        gene.insert("st".into(), json!(g.st));
        gene.insert("ntx".into(), json!(cands.len()));
        let mut d = g.d;
        if !cands.is_empty() {
            let want = g.n.as_ref().and_then(|n| guide?.get(n)).copied().filter(|&w| w != 0);
            let best = match want {
                Some(w) if !cands.iter().any(|t| t.mane) && cands.iter().any(|t| !t.cds.is_empty()) => {
                    gene.insert("guided".into(), json!(1));
                    let key = |t: &Tx| ((span(&t.cds) - w).abs(), -span(&t.ex));
                    cands.iter().filter(|t| !t.cds.is_empty()).copied().reduce(|best, t| if key(t) < key(best) { t } else { best })
                }
                _ => {
                    let key = |t: &Tx| (t.mane, span(&t.cds), span(&t.ex));
                    cands.iter().copied().reduce(|best, t| if key(t) > key(best) { t } else { best })
                }
            }
            .expect("at least one candidate");
            let cds: Vec<(i64, i64)> = best.cds.iter().copied().collect::<BTreeSet<_>>().into_iter().collect();
            let ex: Vec<(i64, i64)> = best.ex.iter().copied().collect::<BTreeSet<_>>().into_iter().collect();
            let ex = if ex.is_empty() { cds.clone() } else { ex };
            let mut tx = Map::new();
            tx.insert("id".into(), json!(best.id));
            tx.insert("ex".into(), json!(ex.iter().map(|&(s, e)| [s, e]).collect::<Vec<_>>()));
            tx.insert("cds".into(), json!(cds.iter().map(|&(s, e)| [s, e]).collect::<Vec<_>>()));
            tx.insert("pid".into(), json!(best.pid));
            if best.mane {
                tx.insert("mane".into(), json!(1));
            }
            if best.tt != 1 {
                tx.insert("tt".into(), json!(best.tt));
            }
            if best.x {
                tx.insert("x".into(), json!(1));
            }
            gene.insert("tx".into(), Value::Object(tx));
            if d.is_empty() {
                d.clone_from(&best.d);
            }
        }
        gene.insert("d".into(), json!(d));
        out.entry(g.chrom).or_default().push(Value::Object(gene));
    }
    for list in out.values_mut() {
        list.sort_by_key(|g| (g["s"].as_i64(), g["e"].as_i64())); // stable: ties keep the annotation's order
    }
    Ok(out)
}

/// {protein id: letters} from a protein FASTA.
/// How many letters a FASTA file holds, over all its records.
fn fasta_length(fna: &Path) -> io::Result<u64> {
    let mut input = Input::open(&fna.to_string_lossy())?;
    let (mut n, mut line) = (0u64, Vec::new());
    while input.line(&mut line)? {
        if line.first() != Some(&b'>') {
            n += line.trim_ascii_end().len() as u64;
        }
    }
    input.finish()?;
    Ok(n)
}

fn read_proteins(faa: &Path) -> io::Result<HashMap<String, String>> {
    let mut input = Input::open(&faa.to_string_lossy())?;
    let (mut prots, mut pid, mut buf) = (HashMap::new(), None::<String>, String::new());
    let mut line = Vec::new();
    while input.line(&mut line)? {
        let text = String::from_utf8_lossy(&line);
        if let Some(rest) = text.strip_prefix('>') {
            if let Some(p) = pid.take() {
                prots.insert(p, std::mem::take(&mut buf));
            }
            pid = Some(rest.split_whitespace().next().ok_or_else(|| bad(format!("{}: a record with no name", faa.display())))?.to_string());
        } else {
            buf.push_str(text.trim());
        }
    }
    if let Some(p) = pid {
        prots.insert(p, buf);
    }
    input.finish()?;
    Ok(prots)
}

/// Translates each representative coding sequence and compares it with NCBI's protein record. A protein the simple
/// model does not reproduce is flagged for the site (tx.x = 1).
fn verify(genes: &mut BTreeMap<String, Vec<Value>>, prots: &HashMap<String, String>, seqdir: &Path) -> io::Result<Value> {
    let (mut checked, mut matched, mut skipped) = (0u64, 0u64, 0u64);
    for (chrom, list) in genes.iter_mut() {
        let wanted = |g: &Value| {
            g["tx"]["cds"].as_array().is_some_and(|c| !c.is_empty()) && g["tx"]["pid"].as_str().is_some_and(|p| prots.contains_key(p))
        };
        if !list.iter().any(wanted) {
            continue;
        }
        let seq = letters::read(seqdir, chrom)?;
        for g in list.iter_mut().filter(|g| wanted(g)) {
            let tx = g["tx"].as_object_mut().unwrap();
            if tx.contains_key("x") {
                skipped += 1;
                continue;
            }
            let mut cds = Vec::new();
            for r in tx["cds"].as_array().unwrap() {
                let (s, e) = (
                    r[0].as_i64().unwrap_or(0).clamp(0, seq.len() as i64) as usize,
                    r[1].as_i64().unwrap_or(0).clamp(0, seq.len() as i64) as usize,
                );
                cds.extend_from_slice(&seq[s..e.max(s)]);
            }
            if g["st"].as_i64() < Some(0) {
                cds = revcomp(&cds);
            }
            let tx = g["tx"].as_object_mut().unwrap();
            let table = tx.get("tt").and_then(Value::as_i64).unwrap_or(1);
            let protein = translate(&cds, u32::try_from(table).unwrap_or(0));
            let protein = protein.trim_end_matches('*');
            checked += 1;
            let ours = format!("M{}", protein.get(1..).unwrap_or(""));
            if prots.get(tx["pid"].as_str().unwrap()) == Some(&ours) {
                matched += 1;
            } else {
                tx.insert("x".into(), json!(1));
            }
        }
    }
    Ok(json!({"checked": checked, "matched": matched, "skipped_exceptions": skipped}))
}

/// Builds one organism.
fn build(o: &Organism, data: &Path, out: &mut impl Write) -> io::Result<()> {
    let src = data.join("raw/ncbi").join(o.dir);
    let dest = data.join("build/v0").join(o.slug);
    fs::create_dir_all(dest.join("genes"))?;
    log(out, &format!("== {}: {}", o.slug, o.dir))?;
    let mut inputs: Vec<PathBuf> = ["_assembly_report.txt", "_genomic.fna.gz", "_genomic.gff.gz", "_protein.faa.gz"]
        .iter()
        .map(|s| find(&src, s))
        .collect::<io::Result<_>>()?;
    if let Some(g) = o.guide {
        inputs.push(data.join("build/v0").join(g).join("meta.json")); // whose gene lengths guided the choice of transcript
    }
    // each extra record's letters, annotation and proteins
    let extra: Vec<(&str, [PathBuf; 3])> = o
        .extra
        .iter()
        .map(|&(name, acc)| {
            let files = ["fna", "gff", "faa"].map(|k| src.join("extra").join(format!("{acc}.{k}.gz")));
            match files.iter().find(|f| !f.is_file()) {
                Some(f) => {
                    Err(io::Error::new(io::ErrorKind::NotFound, format!("{} ({name}): run scripts/fetch_ncbi_records.sh", f.display())))
                }
                None => Ok((acc, files)),
            }
        })
        .collect::<io::Result<_>>()?;
    inputs.extend(extra.iter().flat_map(|(_, f)| f.iter().cloned()));
    let (header, mut chroms) = read_report(&inputs[0], o.extra)?;
    for (acc, files) in &extra {
        // the record's own length: it may be another sample's, a few letters longer or shorter than the report says
        let length = fasta_length(&files[0])?;
        let c =
            chroms.iter_mut().find(|c| c.acc == *acc).ok_or_else(|| bad(format!("{acc}: the assembly report has no molecule for it")))?;
        c.length = length;
    }
    let is_extra = |c: &Chrom| extra.iter().any(|(acc, _)| c.acc == *acc);

    let seqdir = dest.join("seq");
    if sequences_built(&chroms, &seqdir) {
        log(out, "   sequences already built")?;
    } else {
        let own: Vec<Chrom> = chroms.iter().filter(|c| !is_extra(c)).cloned().collect();
        write_sequences(&inputs[1], &own, &seqdir, out)?;
        for (acc, files) in &extra {
            let one: Vec<Chrom> = chroms.iter().filter(|c| c.acc == *acc).cloned().collect();
            write_sequences(&files[0], &one, &seqdir, out)?;
        }
    }
    log(out, "   reading annotation")?;
    let guide = o.guide.map(|g| guide_lengths(g, data)).transpose()?;
    let mut genes = read_gff(&inputs[2], &mut chroms, guide.as_ref())?;
    let mut prots = read_proteins(&inputs[3])?;
    for (_, files) in &extra {
        for (name, list) in read_gff(&files[1], &mut chroms, guide.as_ref())? {
            genes.entry(name).or_default().extend(list);
        }
        prots.extend(read_proteins(&files[2])?);
    }
    log(out, "   checking translations against NCBI proteins")?;
    let stats = verify(&mut genes, &prots, &seqdir)?;
    log(out, &format!("   {stats}"))?;

    let (mut search, mut counts, mut summaries) = (Vec::new(), BTreeMap::<String, u64>::new(), Vec::new());
    for c in &chroms {
        let list = genes.remove(&c.name).unwrap_or_default();
        let mut bins = vec![0u64; BINS];
        for g in &list {
            let b = g["b"].as_str().unwrap_or("");
            *counts.entry(b.to_string()).or_default() += 1;
            if b == "protein_coding" {
                let mid = (g["s"].as_i64().unwrap_or(0) + g["e"].as_i64().unwrap_or(0)).div_euclid(2);
                let k = (mid * BINS as i64).div_euclid(c.length.max(1) as i64);
                bins[k.clamp(0, BINS as i64 - 1) as usize] += 1;
            }
            search.push(search_row(g, &c.name));
        }
        let coding = list.iter().filter(|g| g["b"] == "protein_coding").count();
        let mut summary = json!({
            "name": c.name, "acc": c.acc, "type": c.kind, "length": c.length,
            "genes": list.len(), "coding": coding, "density": bins,
        });
        if c.pieces.len() > 1 {
            summary["pieces"] = json!(c.pieces.len());
        }
        if c.circular {
            summary["circular"] = json!(true);
        }
        if let Some(cen) = c.cen {
            summary["cen"] = json!(cen);
        }
        summaries.push(summary);
        fs::write(dest.join("genes").join(format!("{}.json", c.name)), Value::Array(list).to_string())?;
    }
    write_search(&dest, &search)?;

    let length: u64 = chroms.iter().map(|c| c.length).sum();
    let h = |k: &str| header.get(k).cloned().unwrap_or_default();
    let organism = h("Organism name");
    let meta = json!({
        "slug": o.slug, "common": o.common, "kind": o.kind, "blurb": o.blurb, "order": o.order,
        "scientific": organism.split(" (").next().unwrap_or(""),
        "assembly": h("Assembly name"), "accession": h("RefSeq assembly accession"), "assembly_date": h("Date"),
        "source": "NCBI RefSeq", "source_dir": o.dir, "built_utc": provenance::utc_now(),
        "provenance": provenance::record("evo build genome", &inputs, data)?,
        "length": length, "genes": counts, "translation_check": stats, "chromosomes": summaries,
    });
    fs::write(dest.join("meta.json"), meta.to_string())?;

    let cat_path = data.join("build/v0/catalog.json");
    let mut cat: Vec<Value> = if cat_path.exists() { read_json(&cat_path)?.as_array().cloned().unwrap_or_default() } else { Vec::new() };
    cat.retain(|e| e["slug"] != o.slug);
    let mut entry = Map::new();
    for k in ["slug", "common", "kind", "blurb", "order", "scientific", "assembly", "accession", "length", "genes"] {
        entry.insert(k.into(), meta[k].clone());
    }
    entry.insert("chromosomes".into(), json!(chroms.len()));
    cat.push(Value::Object(entry));
    cat.sort_by_key(|e| e["order"].as_i64());
    let text = serde_json::to_string_pretty(&cat).map_err(io::Error::other)?;
    fs::write(&cat_path, text)?;
    log(out, &format!("   done: {} bp, {} genes", thousands(length), thousands(counts.values().sum())))
}

/// Builds the organisms named (every one when none is), or with `search_only` only their search indexes.
pub fn run(slugs: &[&str], search_only_: bool, data: &Path, out: &mut impl Write) -> io::Result<()> {
    let mut chosen = Vec::new();
    for s in slugs {
        let o = ORGANISMS.iter().find(|o| o.slug == *s).ok_or_else(|| {
            let known: Vec<&str> = ORGANISMS.iter().map(|o| o.slug).collect();
            io::Error::new(io::ErrorKind::InvalidInput, format!("unknown organism '{s}'; choose from {}", known.join(", ")))
        })?;
        chosen.push(o);
    }
    if chosen.is_empty() {
        chosen = ORGANISMS.iter().collect();
    }
    // an organism guided by another one being built goes after it
    let slugs: Vec<&str> = chosen.iter().map(|o| o.slug).collect();
    chosen.sort_by_key(|o| o.guide.is_some_and(|g| slugs.contains(&g)));
    for o in chosen {
        if search_only_ {
            search_only(o.slug, data, out)?;
        } else {
            build(o, data, out)?;
        }
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::gzip::gzip;

    // ----- chromosome 1 of the tiny "human": 60 letters, every gene placed by hand (0-based, half-open) -----
    const CHR1: &str = concat!(
        "ATGGCT",         // 0-6    GENEA exon 1 / CDS 1
        "GGGG",           // 6-10   intron
        "TGGTAA",         // 10-16  GENEA exon 2 / CDS 2: ATG GCT TGG TAA = MAW*
        "CCCCCCCCCCCCCC", // 16-30  GENEA's longer second transcript runs to 22; pseudogene, lncRNA
        "TTATTTCAT",      // 30-39  GENEB on the minus strand: ATG AAA TAA = MK*
        "ATGCCCTGA",      // 39-48  GENEC: MP*, but NCBI says MQ, so the check fails and flags it
        "ATGAAATAA",      // 48-57  GENED (translation exception) and GENEE (protein missing)
        "ACG",            // 57-60
    );
    const MT: &str = "ATGTGATAAAAAAAAAAAAAAAAA"; // table 2: TGA is Trp, so MW*
    const ECOLI: &str = "ATGAAATAGCCC"; // a bacterial gene whose CDS hangs straight off the gene
    const PLASMID: &str = "acgtacgt"; // lower case in the FASTA, upper case in the output

    const REPORT: &str = "# Assembly name:  TinyRef1
# Organism name:  Homo sapiens (human)
# Date:           2024-01-31
# RefSeq assembly accession: GCF_TINY.1
# a comment line without a colon
# Sequence-Name\tSequence-Role\tAssigned-Molecule\tAssigned-Molecule-Location/Type\t...
1\tassembled-molecule\t1\tChromosome\tCM1\t=\tNC_1\tPrimary\t60\tchr1
un1\tunlocalized-scaffold\t1\tChromosome\tGL1\t=\tNT_1\tPrimary\t5\tna
Y\tassembled-molecule\tY\tChromosome\tCMY\t<>\tna\tPrimary\t99\tchrY
MT\tassembled-molecule\tMT\tMitochondrion\tCMM\t=\tNC_M\tnon-nuclear\t24\tchrM
ANONYMOUS\tassembled-molecule\tna\tChromosome\tCME\t=\tNC_E\tPrimary\t12\tna
pX\tassembled-molecule\tna\tPlasmid\tCMP\t=\tNC_P\tPrimary\t8\tna
";

    /// One GFF3 feature; start and end are 0-based half-open here and written 1-based inclusive, as NCBI does.
    fn gff(seqid: &str, ftype: &str, start: i64, end: i64, strand: &str, attrs: &str) -> String {
        format!("{seqid}\tRefSeq\t{ftype}\t{}\t{end}\t.\t{strand}\t.\t{attrs}", start + 1)
    }

    fn human_gff() -> String {
        [
            "##gff-version 3".to_string(),
            "#!genome-build TinyRef1".into(),
            gff("NC_1", "region", 0, 60, "+", "ID=NC_1:1..60"),
            gff("NC_1", "centromere", 30, 34, "+", "ID=cen-1;Note=a model"),
            gff("NC_M", "region", 0, 24, "+", "ID=NC_M:1..24;Is_circular=true;genome=mitochondrion"),
            gff("NC_1", "match", 0, 10, "+", "ID=m1"),
            "too\tshort".into(),
            String::new(),
            gff("NT_1", "gene", 0, 5, "+", "ID=gene-skip;Name=SKIP"), // not an assembled chromosome
            // GENEA: the MANE transcript (12 coding letters) beats a longer one (18)
            gff(
                "NC_1",
                "gene",
                0,
                16,
                "+",
                "ID=gene-A;Dbxref=GeneID:101,HGNC:5;Name=GENEA;gene_biotype=protein_coding;description=alpha%3B globin",
            ),
            gff("NC_1", "mRNA", 0, 16, "+", "ID=rna-A1;Parent=gene-A;transcript_id=NM_1.1;tag=MANE Select;product=a"),
            gff("NC_1", "exon", 0, 6, "+", "ID=exon-A1-1;Parent=rna-A1"),
            gff("NC_1", "exon", 10, 16, "+", "ID=exon-A1-2;Parent=rna-A1"),
            gff("NC_1", "CDS", 0, 6, "+", "ID=cds-A1;Parent=rna-A1;protein_id=NP_1.1;product=alpha protein"),
            gff("NC_1", "CDS", 10, 16, "+", "ID=cds-A1;Parent=rna-A1;protein_id=NP_1.1;product=alpha protein"),
            gff("NC_1", "mRNA", 0, 22, "+", "ID=rna-A2;Parent=gene-A;transcript_id=XM_2.1"),
            gff("NC_1", "exon", 0, 6, "+", "ID=exon-A2-1;Parent=rna-A2"),
            gff("NC_1", "exon", 10, 22, "+", "ID=exon-A2-2;Parent=rna-A2"),
            gff("NC_1", "CDS", 0, 6, "+", "ID=cds-A2;Parent=rna-A2;protein_id=XP_2.1"),
            gff("NC_1", "CDS", 10, 22, "+", "ID=cds-A2;Parent=rna-A2;protein_id=XP_2.1"),
            // GENEB, minus strand
            gff("NC_1", "gene", 30, 39, "-", "ID=gene-B;Name=GENEB;gene_biotype=protein_coding;description=beta"),
            gff("NC_1", "mRNA", 30, 39, "-", "ID=rna-B1;Parent=gene-B;transcript_id=NM_B.1"),
            gff("NC_1", "exon", 30, 39, "-", "ID=exon-B1;Parent=rna-B1"),
            gff("NC_1", "CDS", 30, 39, "-", "ID=cds-B1;Parent=rna-B1;protein_id=NP_B.1"),
            // GENEC: named by the gene= attribute; its translation disagrees with NCBI's protein
            gff("NC_1", "gene", 39, 48, "+", "ID=gene-C;Name=;gene=GENEC;gene_biotype=protein_coding"),
            gff("NC_1", "mRNA", 39, 48, "+", "ID=rna-C1;Parent=gene-C;transcript_id=NM_C.1"),
            gff("NC_1", "CDS", 39, 48, "+", "ID=cds-C1;Parent=rna-C1;protein_id=NP_C.1"),
            // GENED: a translation exception, so the self-check skips it
            gff("NC_1", "gene", 48, 57, "+", "ID=gene-D;Name=GENED;gene_biotype=protein_coding"),
            gff("NC_1", "mRNA", 48, 57, "+", "ID=rna-D1;Parent=gene-D;transcript_id=NM_D.1"),
            gff("NC_1", "CDS", 48, 57, "+", "ID=cds-D1;Parent=rna-D1;protein_id=NP_D.1;exception=ribosomal slippage"),
            // GENEE: partial, and its protein is not in the protein file
            gff("NC_1", "gene", 48, 57, "+", "ID=gene-E;Name=GENEE;gene_biotype=protein_coding"),
            gff("NC_1", "mRNA", 48, 57, "+", "ID=rna-E1;Parent=gene-E;transcript_id=NM_E.1"),
            gff("NC_1", "CDS", 48, 57, "+", "ID=cds-E1;Parent=rna-E1;protein_id=NP_NONE.1;partial=true"),
            // GENEF: no transcripts at all; named by its locus tag
            gff("NC_1", "gene", 16, 20, "+", "ID=gene-F;locus_tag=LT_F;gene_biotype=protein_coding"),
            // a pseudogene without a biotype, and an lncRNA whose description comes from its transcript
            gff("NC_1", "pseudogene", 20, 28, "+", "ID=gene-P;Name=PSEU1"),
            gff("NC_1", "gene", 22, 29, "+", "ID=gene-L;Name=LINC1;gene_biotype=lncRNA"),
            gff("NC_1", "lnc_RNA", 22, 29, "+", "ID=rna-L1;Parent=gene-L;transcript_id=NR_L.1;product=long RNA"),
            gff("NC_1", "exon", 22, 25, "+", "ID=exon-L1-1;Parent=rna-L1"),
            gff("NC_1", "exon", 26, 29, "+", "ID=exon-L1-2;Parent=rna-L1"),
            gff("NC_1", "exon", 26, 29, "+", "ID=exon-orphan;Parent=rna-nowhere"), // parent unknown: ignored
            gff("NC_1", "tRNA", 22, 29, "+", "ID=rna-orphan;Parent=gene-nowhere"), // ditto
            // the mitochondrion: CDS straight off the gene, translation table 2
            gff("NC_M", "gene", 0, 9, "+", "ID=gene-M;Name=MT-X;gene_biotype=protein_coding"),
            gff("NC_M", "CDS", 0, 9, "+", "ID=cds-M;Parent=gene-M;protein_id=YP_M.1;transl_table=2"),
            // the bacterium-like chromosome: no Name, no biotype, no exons
            gff("NC_E", "gene", 0, 9, "+", "ID=gene-E1;locus_tag=b0001"),
            gff("NC_E", "CDS", 0, 9, "+", "ID=cds-E1x;Parent=gene-E1;protein_id=NP_E.1;product=a thing"),
        ]
        .join("\n")
    }

    const HUMAN_PROTEINS: [(&str, &str); 7] =
        [("NP_1.1", "MAW"), ("XP_2.1", "MAWXX"), ("NP_B.1", "MK"), ("NP_C.1", "MQ"), ("NP_D.1", "MK"), ("YP_M.1", "MW"), ("NP_E.1", "MK")];

    // The tiny "bonobo": its GENEA has two transcripts and no MANE tag. Guided by human GENEA (12 coding letters), it
    // must pick the 12-letter one, not the longer 18-letter one.
    const BONOBO_SEQ: &str = "ATGGCTTGGTAACCCCCCAAAAAAAAAAAA";
    const BONOBO_REPORT: &str = "# Assembly name:  TinyPan1
# Organism name:  Pan paniscus (bonobo)
1\tassembled-molecule\t1\tChromosome\tCMB\t=\tNC_B1\tPrimary\t30\tchr1
";
    fn bonobo_gff() -> String {
        [
            gff("NC_B1", "gene", 0, 30, "+", "ID=gene-A;Name=GENEA;gene_biotype=protein_coding;description=alpha"),
            gff("NC_B1", "mRNA", 0, 18, "+", "ID=rna-X1;Parent=gene-A;transcript_id=XM_B1.1"),
            gff("NC_B1", "CDS", 0, 18, "+", "ID=cds-X1;Parent=rna-X1;protein_id=XP_B1.1"),
            gff("NC_B1", "mRNA", 0, 30, "+", "ID=rna-X2;Parent=gene-A;transcript_id=XM_B2.1"),
            gff("NC_B1", "exon", 0, 12, "+", "ID=exon-X2-1;Parent=rna-X2"),
            gff("NC_B1", "exon", 19, 30, "+", "ID=exon-X2-2;Parent=rna-X2"),
            gff("NC_B1", "CDS", 0, 12, "+", "ID=cds-X2;Parent=rna-X2;protein_id=XP_B2.1"),
        ]
        .join("\n")
    }

    /// FASTA text with short, wrapped lines, as NCBI's are (just shorter).
    fn fasta(records: &[(&str, &str)], width: usize) -> String {
        let mut out = String::new();
        for (name, seq) in records {
            out += &format!(">{name} some description\n");
            for chunk in seq.as_bytes().chunks(width) {
                out += std::str::from_utf8(chunk).unwrap();
                out += "\n";
            }
        }
        out
    }

    fn write_assembly(data: &Path, folder: &str, report: &str, records: &[(&str, &str)], gff: &str, proteins: &[(&str, &str)]) {
        let d = data.join("raw/ncbi").join(folder);
        fs::create_dir_all(&d).unwrap();
        fs::write(d.join(format!("{folder}_assembly_report.txt")), report).unwrap();
        fs::write(d.join(format!("{folder}_genomic.fna.gz")), gzip(fasta(records, 7).as_bytes())).unwrap();
        fs::write(d.join(format!("{folder}_genomic.gff.gz")), gzip(format!("{gff}\n").as_bytes())).unwrap();
        fs::write(d.join(format!("{folder}_protein.faa.gz")), gzip(fasta(proteins, 2).as_bytes())).unwrap();
        fs::write(d.join(format!("{folder}_unrelated.txt")), "x").unwrap(); // other files in the folder are ignored
    }

    fn dir_of(slug: &str) -> &'static str {
        ORGANISMS.iter().find(|o| o.slug == slug).unwrap().dir
    }

    struct Built {
        dir: PathBuf,
        log: String,
    }

    impl Drop for Built {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.dir);
        }
    }

    impl Built {
        fn read(&self, rel: &str) -> Value {
            read_json(&self.dir.join("build/v0").join(rel)).unwrap()
        }
        fn genes(&self, slug: &str, chrom: &str) -> BTreeMap<String, Value> {
            let list = self.read(&format!("{slug}/genes/{chrom}.json"));
            list.as_array().unwrap().iter().map(|g| (g["n"].as_str().unwrap().to_string(), g.clone())).collect()
        }
    }

    /// Both tiny organisms, built into a folder of their own.
    fn built(name: &str) -> Built {
        let dir = std::env::temp_dir().join(format!("evo-build-genome-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let chr1 = CHR1.to_lowercase();
        let records = [("NC_1", chr1.as_str()), ("NT_1", "AAAAA"), ("NC_M", MT), ("NC_E", ECOLI), ("NC_P", PLASMID)];
        write_assembly(&dir, dir_of("human"), REPORT, &records, &human_gff(), &HUMAN_PROTEINS);
        write_assembly(
            &dir,
            dir_of("bonobo"),
            BONOBO_REPORT,
            &[("NC_B1", BONOBO_SEQ)],
            &bonobo_gff(),
            &[("XP_B1.1", "MAWPP"), ("XP_B2.1", "MAW")],
        );
        let mut log = Vec::new();
        run(&["bonobo", "human"], false, &dir, &mut log).unwrap(); // the guide, human, is built first
        Built { dir, log: String::from_utf8(log).unwrap() }
    }

    #[test]
    fn sequences_are_written_upper_case_and_only_for_assembled_molecules() {
        let b = built("seq");
        let seq = b.dir.join("build/v0/human/seq");
        let mut names: Vec<String> = fs::read_dir(&seq).unwrap().map(|e| e.unwrap().file_name().to_string_lossy().into_owned()).collect();
        names.sort();
        assert_eq!(names, ["1.seq", "MT.seq", "chromosome.seq", "pX.seq"]);
        assert_eq!(fs::read(seq.join("1.seq")).unwrap(), CHR1.as_bytes());
        assert_eq!(fs::read(seq.join("pX.seq")).unwrap(), b"ACGTACGT");
        assert!(b.log.contains("seq 1 60 bp"), "{}", b.log);
    }

    #[test]
    fn meta_describes_the_assembly() {
        let b = built("meta");
        let m = b.read("human/meta.json");
        assert_eq!(
            (&m["slug"], &m["scientific"], &m["assembly"], &m["accession"], &m["assembly_date"]),
            (&json!("human"), &json!("Homo sapiens"), &json!("TinyRef1"), &json!("GCF_TINY.1"), &json!("2024-01-31"))
        );
        assert_eq!(m["source_dir"], dir_of("human"));
        assert_eq!(m["length"], 60 + 24 + 12 + 8);
        assert_eq!(m["genes"], json!({"protein_coding": 7, "pseudogene": 1, "lncRNA": 1, "other": 1}));
        let names: Vec<Value> =
            m["chromosomes"].as_array().unwrap().iter().map(|c| json!([c["name"], c["acc"], c["type"], c["length"]])).collect();
        assert_eq!(
            names,
            [
                json!(["1", "NC_1", "Chromosome", 60]),
                json!(["MT", "NC_M", "Mitochondrion", 24]),
                json!(["chromosome", "NC_E", "Chromosome", 12]), // no assigned name: called "chromosome"
                json!(["pX", "NC_P", "Plasmid", 8]),             // no assigned name and not a chromosome: its sequence name
            ]
        );
        let shapes: Vec<(&Value, &Value)> = m["chromosomes"].as_array().unwrap().iter().map(|c| (&c["circular"], &c["cen"])).collect();
        assert_eq!(
            shapes,
            [(&Value::Null, &json!([30, 34])), (&json!(true), &Value::Null), (&Value::Null, &Value::Null), (&Value::Null, &Value::Null)],
            "circles and centromeres come from the annotation; nothing is assumed where it says nothing"
        );
        let c1 = &m["chromosomes"][0];
        assert_eq!((&c1["genes"], &c1["coding"]), (&json!(8), &json!(6)));
        let density: Vec<u64> = c1["density"].as_array().unwrap().iter().map(|v| v.as_u64().unwrap()).collect();
        assert_eq!((density.len(), density.iter().sum::<u64>()), (BINS, 6));
        assert_eq!(density[32], 1, "GENEA's middle is letter 8 of 60, so bin 8 * 240 / 60 = 32");
        // checked: GENEA, GENEB, GENEC, MT-X, b0001. GENEC disagrees; GENED is skipped; GENEE has no NCBI protein
        assert_eq!(m["translation_check"], json!({"checked": 5, "matched": 4, "skipped_exceptions": 1}));
        let inputs = m["provenance"]["inputs"].as_array().unwrap();
        assert_eq!(inputs.len(), 4, "report, letters, annotation, proteins");
        assert_eq!(b.read("bonobo/meta.json")["provenance"]["inputs"].as_array().unwrap().len(), 5, "and the guide's meta.json");
    }

    #[test]
    fn genes_get_one_transcript_each() {
        let b = built("genes");
        let genes = b.genes("human", "1");
        let a = &genes["GENEA"];
        assert_eq!((&a["id"], &a["s"], &a["e"], &a["st"], &a["ntx"]), (&json!("101"), &json!(0), &json!(16), &json!(1), &json!(2)));
        assert_eq!(a["d"], "alpha; globin", "%3B unescaped");
        assert_eq!(
            a["tx"],
            json!({"id": "NM_1.1", "ex": [[0, 6], [10, 16]], "cds": [[0, 6], [10, 16]], "pid": "NP_1.1", "mane": 1}),
            "MANE beats longer"
        );
        assert!(a.get("guided").is_none());
        let gb = &genes["GENEB"];
        assert_eq!((&gb["st"], &gb["tx"]["cds"]), (&json!(-1), &json!([[30, 39]])));
        assert!(gb["tx"].get("x").is_none(), "MK, as NCBI says");
        assert_eq!(genes["GENEC"]["tx"]["x"], 1, "a protein the simple model gets wrong is flagged");
        assert_eq!(genes["GENED"]["tx"]["x"], 1, "a translation exception is flagged");
        assert_eq!(genes["GENEE"]["tx"]["x"], 1, "a partial CDS is flagged");
        let f = &genes["LT_F"];
        assert_eq!((&f["lt"], &f["ntx"], &f["b"]), (&json!("LT_F"), &json!(0), &json!("protein_coding")));
        assert!(f.get("tx").is_none());
        assert_eq!(genes["PSEU1"]["b"], "pseudogene");
        let linc = &genes["LINC1"];
        assert_eq!((&linc["d"], &linc["tx"]["cds"], &linc["tx"]["ex"]), (&json!("long RNA"), &json!([]), &json!([[22, 25], [26, 29]])));
        assert!(!genes.contains_key("SKIP"));
        let order: Vec<(i64, i64)> =
            b.read("human/genes/1.json").as_array().unwrap().iter().map(|g| (g["s"].as_i64().unwrap(), g["e"].as_i64().unwrap())).collect();
        assert!(order.windows(2).all(|w| w[0] <= w[1]), "sorted by start, then end");
        let mt = &b.genes("human", "MT")["MT-X"];
        assert_eq!(mt["tx"], json!({"id": "", "ex": [[0, 9]], "cds": [[0, 9]], "pid": "YP_M.1", "tt": 2}));
        let e = &b.genes("human", "chromosome")["b0001"];
        assert_eq!((&e["b"], &e["d"], &e["tx"]["ex"]), (&json!("other"), &json!("a thing"), &json!([[0, 9]])));
        assert_eq!(b.read("human/genes/pX.json"), json!([]));
    }

    #[test]
    fn a_close_relative_is_guided_by_its_relative() {
        let b = built("guided");
        let a = &b.genes("bonobo", "1")["GENEA"];
        assert_eq!(a["guided"], 1);
        assert_eq!((&a["tx"]["id"], &a["tx"]["cds"]), (&json!("XM_B2.1"), &json!([[0, 12]])));
        assert_eq!(b.read("bonobo/meta.json")["translation_check"]["matched"], 1);
    }

    #[test]
    fn search_index_and_catalog() {
        let b = built("search");
        let idx = b.read("human/search/index.json");
        assert_eq!((&idx["version"], &idx["genes"], &idx["rows"], &idx["names"]), (&json!(1), &json!(10), &json!(512), &json!(["b0001"])));
        let rows = b.read("human/search/n/0.json");
        let rows = rows.as_array().unwrap();
        let names: Vec<String> = rows.iter().map(|r| r[0].as_str().unwrap().to_lowercase()).collect();
        assert!(names.windows(2).all(|w| w[0] <= w[1]));
        assert!(rows.contains(&json!(["GENEA", "1", 0, 16, "alpha; globin", "protein_coding"])));
        let words = b.read("human/search/w/0.json");
        let globin = words.as_array().unwrap().iter().find(|w| w[0] == "globin").unwrap();
        assert_eq!(
            globin[1].as_array().unwrap().iter().map(|k| &rows[k.as_u64().unwrap() as usize][0]).collect::<Vec<_>>(),
            [&json!("GENEA")]
        );
        let cat = b.read("catalog.json");
        assert_eq!(cat.as_array().unwrap().iter().map(|o| o["slug"].clone()).collect::<Vec<_>>(), [json!("bonobo"), json!("human")]);
        let human = &cat[1];
        assert_eq!((&human["chromosomes"], &human["length"], &human["common"]), (&json!(4), &json!(104), &json!("Human")));
        assert!(human.get("translation_check").is_none());
    }

    #[test]
    fn rebuilds_reuse_letters_and_search_only_rebuilds_the_same_index() {
        let b = built("rebuild");
        let mut log = Vec::new();
        run(&["human"], false, &b.dir, &mut log).unwrap();
        assert!(String::from_utf8(log).unwrap().contains("sequences already built"));
        assert_eq!(b.read("catalog.json").as_array().unwrap().len(), 2, "the entry is replaced, not added");
        // a packed .seq2 in place of the .seq counts as built, and is what the check reads
        let seq = b.dir.join("build/v0/human/seq");
        for name in ["1", "MT", "chromosome", "pX"] {
            let one = seq.join(format!("{name}.seq"));
            fs::write(seq.join(format!("{name}.seq2")), letters::pack(&fs::read(&one).unwrap()).unwrap()).unwrap();
            fs::remove_file(one).unwrap();
        }
        let mut log = Vec::new();
        run(&["human"], false, &b.dir, &mut log).unwrap();
        assert!(String::from_utf8(log).unwrap().contains("sequences already built"));
        assert_eq!(b.read("human/meta.json")["translation_check"]["matched"], 4);

        let before = (b.read("human/search/index.json"), b.read("human/search/n/0.json"));
        fs::remove_file(b.dir.join("build/v0/human/search/index.json")).unwrap();
        let mut log = Vec::new();
        run(&["human"], true, &b.dir, &mut log).unwrap();
        assert!(String::from_utf8(log).unwrap().contains("search index for 10 genes"));
        assert_eq!((b.read("human/search/index.json"), b.read("human/search/n/0.json")), before);
        fs::remove_dir_all(b.dir.join("build/v0/human/genes")).unwrap();
        let e = run(&["bonobo"], false, &b.dir, &mut Vec::new()).unwrap_err();
        assert!(e.to_string().contains("build human first"), "{e}");
        let e = run(&["dodo"], false, &b.dir, &mut Vec::new()).unwrap_err();
        assert!(e.to_string().contains("unknown organism 'dodo'"), "{e}");
    }

    fn rows_of(names: &[(&str, &str)]) -> Vec<SearchRow> {
        names
            .iter()
            .map(|(n, d)| SearchRow {
                name: n.to_string(),
                chrom: "1".into(),
                start: 0,
                end: 1,
                description: d.to_string(),
                biotype: "protein_coding".into(),
            })
            .collect()
    }

    #[test]
    fn search_words_and_files() {
        assert_eq!(search_words("Beta-2 microglobulin, a (MHC) I"), ["beta", "microglobulin", "mhc"]);
        let rows: Vec<SearchRow> = (0..25)
            .map(|k| SearchRow {
                name: format!("G{k:03}"),
                chrom: "1".into(),
                start: k,
                end: k + 1,
                description: format!("kinase {} alpha", k % 3),
                biotype: "protein_coding".into(),
            })
            .collect();
        let files = search_index(&rows, 10, 20);
        let idx = &files["index.json"];
        assert_eq!(idx["names"], json!(["g000", "g010", "g020"]));
        assert_eq!((0..3).map(|i| files[&format!("n/{i}.json")].as_array().unwrap().len()).collect::<Vec<_>>(), [10, 10, 5]);
        // "alpha" and "kinase" hold 25 genes each: each fills a word file on its own
        assert_eq!(idx["words"], json!(["alpha", "kinase"]));
        assert_eq!(files["w/0.json"], json!([["alpha", (0..25).collect::<Vec<_>>()]]));
        assert_eq!(files["w/1.json"], json!([["kinase", (0..25).collect::<Vec<_>>()]]));
        assert!(!files.contains_key("w/2.json"));
        assert_eq!(search_index(&[], 10, 20)["index.json"]["words"], json!([]));
        assert_eq!(search_rows(r#"[["A", "1", 0, 5, "x", "y"]]"#).unwrap()[0].end, 5);
        assert!(search_rows(r#"[["A", "1", 0, 5, "x"]]"#).is_err());
        assert!(search_rows("{}").is_err());

        let rows = rows_of(&[
            ("HBB", "hemoglobin subunit beta"),
            ("hba1", "hemoglobin subunit alpha 1"),
            ("TP53", "tumor protein p53"),
            ("BRCA2", "BRCA2 DNA repair associated"),
            ("HBB", ""),
        ]);
        let files = search_index(&rows, 2, 3);
        let idx = &files["index.json"];
        assert_eq!((&idx["genes"], &idx["rows"], &idx["names"]), (&json!(5), &json!(2), &json!(["brca2", "hbb", "tp53"])));
        let ordered: Vec<Value> = (0..3).flat_map(|i| files[&format!("n/{i}.json")].as_array().unwrap().clone()).collect();
        assert_eq!(ordered.iter().map(|r| r[0].as_str().unwrap()).collect::<Vec<_>>(), ["BRCA2", "hba1", "HBB", "HBB", "TP53"]);
        let n_words = idx["words"].as_array().unwrap().len();
        let entries: Vec<Value> = (0..n_words).flat_map(|i| files[&format!("w/{i}.json")].as_array().unwrap().clone()).collect();
        let words: Vec<&str> = entries.iter().map(|e| e[0].as_str().unwrap()).collect();
        assert!(words.windows(2).all(|w| w[0] < w[1]));
        let found: HashMap<&str, &Value> = entries.iter().map(|e| (e[0].as_str().unwrap(), &e[1])).collect();
        assert_eq!(found["hemoglobin"], &json!([1, 2]));
        assert_eq!(found["brca2"], &json!([0]));
        assert!(!found.contains_key("1"), "single characters are not words");
    }

    #[test]
    fn attributes_are_unescaped_as_python_does() {
        let a = parse_attrs("ID=a;Note=x%2Cy=z;flag;ID=b");
        assert_eq!((a["ID"].as_str(), a["Note"].as_str(), a.len()), ("b", "x,y=z", 2));
        assert_eq!(unquote("a%3Bb"), "a;b");
        assert_eq!(unquote("100%"), "100%");
        assert_eq!(unquote("%zz%4"), "%zz%4");
        assert_eq!(unquote("caf%C3%A9 %e2%80%99"), "café \u{2019}");
        assert_eq!(unquote("é%41"), "éA");
        assert_eq!(unquote("%FF"), "\u{FFFD}");
        assert_eq!(thousands(1_234_567), "1,234,567");
    }

    fn scratch(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("evo-build-genome-piece-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    fn chrom(name: &str, acc: &str, length: u64) -> Chrom {
        Chrom { name: name.into(), acc: acc.into(), kind: "Chromosome".into(), length, circular: false, cen: None, pieces: Vec::new() }
    }

    #[test]
    fn sequences_must_be_whole_and_the_right_length() {
        let d = scratch("seqs");
        let fna = d.join("short.fna.gz");
        fs::write(&fna, gzip(b">NC_X\nACGT\n")).unwrap();
        let seqs = d.join("seqs");
        assert!(write_sequences(&fna, &[chrom("x", "NC_X", 5)], &seqs, &mut Vec::new()).is_err());
        assert_eq!(fs::read_dir(&seqs).unwrap().count(), 0, "a wrong-length sequence is not kept, not even as a temp file");

        let whole = gzip(format!(">NC_A\n{}\n", "ACGT".repeat(5000)).as_bytes());
        fs::write(&fna, &whole[..whole.len() / 2]).unwrap(); // a download cut off half way
        assert!(write_sequences(&fna, &[chrom("a", "NC_A", 20000)], &seqs, &mut Vec::new()).is_err());
        assert!(!seqs.join("a.seq").exists());

        fs::write(&fna, gzip(b">NC_B first\nAC\ngt  \n>NC_A\nACGT\n>NT_UNWANTED\nNNNN\n")).unwrap();
        let mut log = Vec::new();
        write_sequences(&fna, &[chrom("a", "NC_A", 4), chrom("b", "NC_B", 4)], &seqs, &mut log).unwrap();
        assert_eq!(fs::read(seqs.join("a.seq")).unwrap(), b"ACGT");
        assert_eq!(fs::read(seqs.join("b.seq")).unwrap(), b"ACGT");
        assert_eq!(fs::read_dir(&seqs).unwrap().count(), 2, "no temporary files left behind");
        assert!(String::from_utf8(log).unwrap().contains("seq b 4 bp"));

        // the last sequence has the right length, but the file is damaged after it
        let mut damaged = gzip(b">NC_A\nACGT\n");
        let n = damaged.len();
        damaged[n - 6] ^= 0xff; // the stored CRC
        fs::remove_file(seqs.join("a.seq")).unwrap();
        fs::write(&fna, damaged).unwrap();
        assert!(write_sequences(&fna, &[chrom("a", "NC_A", 4)], &seqs, &mut Vec::new()).is_err());
        assert!(!seqs.join("a.seq").exists() && !seqs.join("a.seq.tmp").exists());
        fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn a_linkage_group_is_a_chromosome() {
        // the honey bee's report: its chromosomes are linkage groups, and its mitochondrion is listed twice, once with
        // no RefSeq accession (that row is left out)
        let d = scratch("lg");
        let report = d.join("report.txt");
        fs::write(
            &report,
            "# Organism name:  Apis mellifera (honey bee)\n\
Group1\tassembled-molecule\tLG1\tLinkage Group\tCM1\t=\tNC_L1\tPrimary\t27\tna\n\
MT\tassembled-molecule\tMT\tMitochondrion\tCMM\t<>\tna\tnon-nuclear\t16\tna\n\
MT\tassembled-molecule\tMT\tMitochondrion\tna\t<>\tNC_M\tnon-nuclear\t16\tna\n",
        )
        .unwrap();
        let (header, chroms) = read_report(&report, &[]).unwrap();
        assert_eq!(header["Organism name"], "Apis mellifera (honey bee)");
        let got: Vec<(&str, &str, &str)> = chroms.iter().map(|c| (c.name.as_str(), c.acc.as_str(), c.kind.as_str())).collect();
        assert_eq!(got, [("LG1", "NC_L1", "Chromosome"), ("MT", "NC_M", "Mitochondrion")]);
        fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn files_must_be_there_and_readable() {
        let d = scratch("asm");
        let asm = d.join("asm");
        fs::create_dir_all(&asm).unwrap();
        assert!(find(&asm, "_genomic.fna.gz").unwrap_err().to_string().contains("expected one *_genomic.fna.gz"));
        fs::write(asm.join("asm_genomic.fna.gz"), "").unwrap();
        assert_eq!(find(&asm, "_genomic.fna.gz").unwrap(), asm.join("asm_genomic.fna.gz"));
        let faa = d.join("a.faa.gz");
        fs::write(&faa, gzip(b"")).unwrap();
        assert!(read_proteins(&faa).unwrap().is_empty());
        fs::write(&faa, gzip(b">\nMK\n")).unwrap();
        assert!(read_proteins(&faa).is_err(), "a record with no name");
        let report = d.join("r.txt");
        fs::write(&report, "\n1\tassembled-molecule\t1\tChromosome\tCM1\t=\tNC_1\n").unwrap();
        assert!(read_report(&report, &[]).is_err(), "too few columns");
        fs::write(&report, "1\tassembled-molecule\t1\tChromosome\tCM1\t=\tNC_1\tPrimary\tlong\n").unwrap();
        assert!(read_report(&report, &[]).is_err(), "a length that is not a number");
        let gff_path = d.join("a.gff.gz");
        fs::write(&gff_path, gzip(gff("NC_1", "gene", 0, 5, "+", "ID=g").replace("\t1\t", "\tx\t").as_bytes())).unwrap();
        assert!(read_gff(&gff_path, &mut [chrom("1", "NC_1", 9)], None).is_err());
        fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn a_gene_listed_twice_keeps_its_place_and_takes_its_last_line() {
        let d = scratch("twice");
        let gff_path = d.join("a.gff.gz");
        let lines = [
            gff("NC_1", "gene", 0, 9, "+", "ID=g1;Name=FIRST"),
            gff("NC_1", "gene", 0, 9, "+", "ID=g2;Name=SECOND"),
            gff("NC_1", "gene", 0, 9, "+", "ID=g1;Name=AGAIN;description=b%"),
            gff("NC_1", "mRNA", 0, 9, "+", "ID=t1;Parent=g1;transcript_id=T1"),
            gff("NC_1", "CDS", 0, 9, "+", "ID=c1;Parent=t1;transl_table=x"),
        ];
        fs::write(&gff_path, gzip(lines[..4].join("\n").as_bytes())).unwrap();
        let genes = read_gff(&gff_path, &mut [chrom("1", "NC_1", 9)], None).unwrap();
        let names: Vec<&Value> = genes["1"].iter().map(|g| &g["n"]).collect();
        assert_eq!(names, [&json!("AGAIN"), &json!("SECOND")]);
        assert_eq!(genes["1"][0]["d"], "b%");
        fs::write(&gff_path, gzip(lines.join("\n").as_bytes())).unwrap();
        assert!(read_gff(&gff_path, &mut [chrom("1", "NC_1", 9)], None).is_err(), "a translation table that is not a number");
        fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn a_chromosome_known_only_in_pieces_is_laid_end_to_end() {
        // the monarch's report: chromosome 3 is only unlocalized pieces, chromosome 2 is assembled and has a loose piece
        // of its own (left out), and chromosome 4 is assembled
        let d = scratch("pieces");
        let report = d.join("report.txt");
        fs::write(
            &report,
            "c2\tassembled-molecule\t2\tChromosome\tCM2\t=\tNC_2\tPrimary\t8\tna\n\
c4\tassembled-molecule\t4\tChromosome\tCM4\t=\tNC_4\tPrimary\t4\tna\n\
cz\tassembled-molecule\tZ\tChromosome\tCMZ\t=\tNC_Z\tPrimary\t4\tna\n\
MT\tassembled-molecule\tMT\tMitochondrion\tCMM\t=\tNC_M\tnon-nuclear\t4\tna\n\
p1\tunlocalized-scaffold\t3\tChromosome\tJ1\t=\tNW_A\tPrimary\t6\tna\n\
p2\tunlocalized-scaffold\t2\tChromosome\tJ2\t=\tNW_L\tPrimary\t5\tna\n\
p3\tunlocalized-scaffold\t3\tChromosome\tJ3\t=\tNW_B\tPrimary\t3\tna\n\
p4\tunlocalized-scaffold\t3\tChromosome\tJ4\t=\tna\tPrimary\t3\tna\n\
u1\tunplaced-scaffold\tna\tna\tJ5\t=\tNW_U\tPrimary\t3\tna\n",
        )
        .unwrap();
        let (_, chroms) = read_report(&report, &[]).unwrap();
        let got: Vec<(&str, &str, u64)> = chroms.iter().map(|c| (c.name.as_str(), c.acc.as_str(), c.length)).collect();
        assert_eq!(got, [("2", "NC_2", 8), ("3", "NW_A+NW_B", 6 + GAP + 3), ("4", "NC_4", 4), ("Z", "NC_Z", 4), ("MT", "NC_M", 4)]);
        assert_eq!(chroms[1].pieces, [("NW_A".to_string(), 0, 6), ("NW_B".to_string(), 6 + GAP, 3)]);

        // the letters: the pieces joined by GAP unknown letters, whatever order the FASTA has them in
        let (fna, seqs) = (d.join("a.fna.gz"), d.join("seqs"));
        fs::write(&fna, gzip(b">NW_B\nccc\n>NC_4\nACGT\n>NW_A\nAAA\nTTT\n>NW_L\nGGGGG\n")).unwrap();
        let mut log = Vec::new();
        write_sequences(&fna, &chroms[1..3], &seqs, &mut log).unwrap();
        let three = fs::read(seqs.join("3.seq")).unwrap();
        assert_eq!(three.len() as u64, chroms[1].length);
        assert_eq!((&three[..6], &three[6 + GAP as usize..]), (&b"AAATTT"[..], &b"CCC"[..]));
        assert!(three[6..6 + GAP as usize].iter().all(|&b| b == b'N'));
        assert!(String::from_utf8(log).unwrap().contains("seq 3 109 bp, from 2 pieces"));
        assert!(sequences_built(&chroms[1..3], &seqs));
        // a piece missing from the FASTA, or of the wrong length, is an error
        fs::write(&fna, gzip(b">NW_A\nAAATTT\n")).unwrap();
        assert!(write_sequences(&fna, &chroms[1..2], &seqs, &mut Vec::new()).unwrap_err().to_string().contains("NW_B"));
        fs::write(&fna, gzip(b">NW_A\nAAATTT\n>NW_B\nCC\n")).unwrap();
        assert!(write_sequences(&fna, &chroms[1..2], &seqs, &mut Vec::new()).unwrap_err().to_string().contains("2 letters"));

        // the genes: a gene on the second piece moves along by where that piece starts
        let gff_path = d.join("a.gff.gz");
        fs::write(&gff_path, gzip(gff("NW_B", "gene", 0, 2, "+", "ID=g1;Name=LATE").as_bytes())).unwrap();
        let genes = read_gff(&gff_path, &mut chroms.clone(), None).unwrap();
        assert_eq!((&genes["3"][0]["n"], &genes["3"][0]["s"], &genes["3"][0]["e"]), (&json!("LATE"), &json!(6 + GAP), &json!(8 + GAP)));
        fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn a_molecule_the_assembly_leaves_out_comes_from_its_own_record() {
        // the fire ant: its RefSeq assembly lists the mitochondrion with no RefSeq accession, and leaves it out of its
        // files; it comes from a record of its own in extra/, whose length (24) differs from the report's (99)
        let dir = std::env::temp_dir().join(format!("evo-build-genome-extra-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let folder = dir_of("fireant");
        let report = "# Organism name:  Solenopsis invicta (red fire ant)\n\
1\tassembled-molecule\t1\tChromosome\tCM1\t=\tNC_F1\tPrimary\t8\tna\n\
MT\tassembled-molecule\tMT\tMitochondrion\tCMM\t<>\tna\tnon-nuclear\t99\tna\n";
        write_assembly(&dir, folder, report, &[("NC_F1", "ACGTACGT")], &gff("NC_F1", "region", 0, 8, "+", "ID=r"), &[]);
        let mut log = Vec::new();
        let err = run(&["fireant"], false, &dir, &mut log).unwrap_err().to_string();
        assert!(err.contains("NC_014672.1.fna.gz (MT): run scripts/fetch_ncbi_records.sh"), "{err}");

        let extra = dir.join("raw/ncbi").join(folder).join("extra");
        fs::create_dir_all(&extra).unwrap();
        fs::write(extra.join("NC_014672.1.fna.gz"), gzip(fasta(&[("NC_014672.1", MT)], 7).as_bytes())).unwrap();
        let mt_gff = [
            gff("NC_014672.1", "region", 0, 24, "+", "ID=r;Is_circular=true"),
            gff("NC_014672.1", "gene", 0, 9, "+", "ID=gene-c;Name=COX1;gene_biotype=protein_coding"),
            gff("NC_014672.1", "CDS", 0, 9, "+", "ID=cds-c;Parent=gene-c;protein_id=YP_1.1;transl_table=5"),
        ];
        fs::write(extra.join("NC_014672.1.gff.gz"), gzip(mt_gff.join("\n").as_bytes())).unwrap();
        fs::write(extra.join("NC_014672.1.faa.gz"), gzip(fasta(&[("YP_1.1", "MW")], 60).as_bytes())).unwrap();
        run(&["fireant"], false, &dir, &mut log).unwrap();
        let m = read_json(&dir.join("build/v0/fireant/meta.json")).unwrap();
        let mt = &m["chromosomes"][1];
        assert_eq!(
            (&mt["name"], &mt["acc"], &mt["length"], &mt["circular"], &mt["coding"]),
            (&json!("MT"), &json!("NC_014672.1"), &json!(24), &json!(true), &json!(1))
        );
        assert_eq!(m["translation_check"]["matched"], 1, "the record's protein, read with table 5");
        assert_eq!(fs::read(dir.join("build/v0/fireant/seq/MT.seq")).unwrap(), MT.as_bytes());
        assert!(m["provenance"].to_string().contains("NC_014672.1.gff.gz"), "the record is among the inputs");

        // a report with no molecule for the record is an error
        let d = dir.join("raw/ncbi").join(folder);
        fs::write(d.join(format!("{folder}_assembly_report.txt")), "1\tassembled-molecule\t1\tChromosome\tCM1\t=\tNC_F1\tPrimary\t8\tna\n")
            .unwrap();
        let err = run(&["fireant"], false, &dir, &mut log).unwrap_err().to_string();
        assert!(err.contains("NC_014672.1: the assembly report has no molecule for it"), "{err}");
        fs::remove_dir_all(&dir).unwrap();
    }
}
