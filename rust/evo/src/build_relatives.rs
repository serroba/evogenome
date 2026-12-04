//! `evo build relatives`: genome-wide numbers for the "relatives" chapter, from the per-chromosome counts
//! (was pipeline/build_relatives.py).
//!
//! Input, made by `evo vcf count` and `evo vcf pair`, one file per chromosome, under <counts>
//! (<build>/archaic/counts/w1m unless named on the command line):
//!   <counts>/<Individual>/<chrom>.tsv   chrom, Mb window, confident calls, one-copy differences, two-copy differences
//!   <counts>/<A>_vs_<B>/<chrom>.tsv     chrom, Mb window, sites, A-vs-reference, B-vs-reference, A-vs-B,
//!                                       A one-copy, B one-copy
//!
//! Output: <build>/archaic/genome.json. <build> is <data>/build/v0.
//!
//! "Differences per 1,000 letters" counts a difference on both copies as 1 and on one of the two copies as 1/2,
//! which is the chance that one randomly picked copy of the letter differs. Only letters with a confident call
//! (genotype quality 30 or more, in the stretches the original study marked as reliably mappable) count.

use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};

use serde_json::{json, Map, Value};

use crate::build_calls::thousands;
use crate::provenance;

const WHO: [&str; 3] = ["Altai", "Denisova", "Vindija33.19"];
const CHROMS: [&str; 23] =
    ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15", "16", "17", "18", "19", "20", "21", "22", "X"];
pub const COUNTS: &str = "build/v0/archaic/counts/w1m";

fn rows(path: &Path) -> io::Result<Vec<Vec<String>>> {
    Ok(fs::read_to_string(path)?.lines().filter(|l| !l.trim().is_empty()).map(|l| l.split('\t').map(String::from).collect()).collect())
}

fn field<T: std::str::FromStr>(row: &[String], i: usize, path: &Path) -> io::Result<T> {
    row.get(i).and_then(|v| v.trim().parse().ok()).ok_or_else(|| {
        io::Error::new(io::ErrorKind::InvalidData, format!("{}: column {} is missing or not a number", path.display(), i + 1))
    })
}

/// `x` rounded to three decimals the way Python's round(x, 3) does: the nearest of the decimals, ties to even,
/// on the exact value of the double. Rust's formatting rounds the same way.
fn round3(x: f64) -> f64 {
    format!("{x:.3}").parse().unwrap_or(x)
}

/// The files of `dir` for every chromosome that has one, in chromosome order.
fn chromosome_files(dir: &Path) -> Vec<(&'static str, PathBuf)> {
    CHROMS.iter().map(|&c| (c, dir.join(format!("{c}.tsv")))).filter(|(_, p)| p.exists()).collect()
}

fn individual(dir: &Path, inputs: &mut Vec<PathBuf>) -> io::Result<Option<Value>> {
    let (mut bins, mut tot) = (Map::new(), [0u64; 3]);
    for (c, p) in chromosome_files(dir) {
        let mut chrom = Vec::new();
        for r in rows(&p)? {
            let b = [field::<u64>(&r, 2, &p)?, field(&r, 3, &p)?, field(&r, 4, &p)?];
            for i in 0..3 {
                tot[i] += b[i];
            }
            chrom.push(json!(b));
        }
        bins.insert(c.to_string(), json!(chrom));
        inputs.push(p);
    }
    let [call, het, hom] = tot;
    if bins.is_empty() || call == 0 {
        return Ok(None);
    }
    let (call, hetf, homf) = (call as f64, het as f64, hom as f64);
    Ok(Some(json!({
        "chromosomes_done": bins.len(),
        "confident_letters": call as u64,
        "one_copy": het,
        "both_copies": hom,
        "per_1000_vs_reference": round3(1000.0 * (homf + hetf / 2.0) / call),
        "own_copies_differ_per_1000": round3(1000.0 * hetf / call),
        "bins": bins, // per chromosome, per 1 Mb: [confident calls, one-copy differences, two-copy differences]
    })))
}

fn pair(dir: &Path, name: &str, inputs: &mut Vec<PathBuf>) -> io::Result<Option<Value>> {
    let (mut tot, mut done) = ([0f64; 6], 0);
    for (_, p) in chromosome_files(dir) {
        done += 1;
        for r in rows(&p)? {
            for (i, t) in tot.iter_mut().enumerate() {
                *t += field::<f64>(&r, 2 + i, &p)?;
            }
        }
        inputs.push(p);
    }
    let [n, a_r, b_r, a_b, h_a, h_b] = tot;
    let Some((a, b)) = name.split_once("_vs_") else { return Ok(None) };
    if done == 0 || n == 0.0 {
        return Ok(None);
    }
    Ok(Some(json!({
        "a": a,
        "b": b,
        "chromosomes_done": done,
        "letters_compared": n as u64,
        "per_1000": {
            format!("{a}_vs_reference"): round3(1000.0 * a_r / n),
            format!("{b}_vs_reference"): round3(1000.0 * b_r / n),
            format!("{a}_vs_{b}"): round3(1000.0 * a_b / n),
        },
        "own_copies_differ_per_1000": {a: round3(1000.0 * h_a / n), b: round3(1000.0 * h_b / n)},
    })))
}

/// Builds <data>/build/v0/archaic/genome.json from the counts under `counts` (COUNTS under <data> when None).
pub fn run(counts: Option<&Path>, data: &Path, log: &mut impl Write) -> io::Result<()> {
    let counts = counts.map_or_else(|| data.join(COUNTS), Path::to_path_buf);
    let mut inputs = Vec::new();
    let mut individuals = Map::new();
    for who in WHO {
        if let Some(v) = individual(&counts.join(who), &mut inputs)? {
            individuals.insert(who.to_string(), v);
        }
    }
    let mut names: Vec<String> =
        fs::read_dir(&counts)?.map(|e| Ok(e?.file_name().to_string_lossy().into_owned())).collect::<io::Result<_>>()?;
    names.sort();
    let mut pairs = Map::new();
    for name in names.iter().filter(|n| n.contains("_vs_")) {
        if let Some(v) = pair(&counts.join(name), name, &mut inputs)? {
            pairs.insert(name.clone(), v);
        }
    }
    for (who, v) in &individuals {
        writeln!(
            log,
            "{who}: {} chromosomes, {} confident letters, {} per 1000 vs reference, own copies differ {} per 1000",
            v["chromosomes_done"],
            thousands(v["confident_letters"].as_u64().unwrap_or(0)),
            v["per_1000_vs_reference"],
            v["own_copies_differ_per_1000"]
        )?;
    }
    for (k, v) in &pairs {
        writeln!(
            log,
            "{k}: {} chromosomes, {} letters: {} {}",
            v["chromosomes_done"],
            thousands(v["letters_compared"].as_u64().unwrap_or(0)),
            v["per_1000"],
            v["own_copies_differ_per_1000"]
        )?;
    }
    let out = json!({
        "built_utc": provenance::utc_now(),
        "reference": "hg19/GRCh37",
        "min_gq": 30,
        "window": 1_000_000,
        "individuals": individuals,
        "pairs": pairs,
        "provenance": provenance::record("evo build relatives", &inputs, data)?,
    });
    let dest = data.join("build/v0/archaic");
    fs::create_dir_all(&dest)?;
    let part = dest.join("genome.json.part");
    fs::write(&part, serde_json::to_string(&out).map_err(io::Error::other)?)?;
    fs::rename(&part, dest.join("genome.json"))?;
    writeln!(log, "wrote {}", dest.join("genome.json").display())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn put(p: &Path, text: &str) {
        fs::create_dir_all(p.parent().unwrap()).unwrap();
        fs::write(p, text).unwrap();
    }

    #[test]
    fn rounds_like_python() {
        assert_eq!(round3(1.5), 1.5);
        // what python3 -c "print([round(x, 3) for x in (...)])" prints: exact halves go to the even neighbour
        for (x, want) in
            [(2.0005, 2.001), (0.0015, 0.002), (0.0625, 0.062), (0.1875, 0.188), (1.0625, 1.062), (0.00125, 0.001), (0.0005, 0.001)]
        {
            assert_eq!(round3(x), want, "{x}");
        }
        assert_eq!(round3(1000.0 * 6.0 / 4000.0), 1.5);
        assert_eq!(round3(2.0 / 3.0), 0.667);
    }

    #[test]
    fn genome_wide_numbers() {
        let d = std::env::temp_dir().join(format!("evo-relatives-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        let counts = d.join(COUNTS);
        put(&counts.join("Altai/21.tsv"), "21\t9\t1000\t4\t1\n21\t10\t3000\t2\t2\n"); // 4000 letters, 6 one-copy, 3 both
        put(&counts.join("Altai/X.tsv"), "\n");
        fs::create_dir_all(counts.join("Denisova")).unwrap(); // downloaded nothing yet: not an individual
        put(&counts.join("Altai_vs_Denisova/21.tsv"), "21\t9\t2000\t3.0\t4.0\t2.50\t1\t2\n");
        put(&counts.join("Altai_vs_Vindija33.19/21.tsv"), "21\t9\t0\t0\t0\t0\t0\t0\n"); // a file, nothing compared
        fs::create_dir_all(counts.join("Altai_vs_Nobody")).unwrap();
        let mut log = Vec::new();
        run(None, &d, &mut log).unwrap();
        let log = String::from_utf8(log).unwrap();
        assert!(log.contains("Altai: 2 chromosomes, 4,000 confident letters, 1.5 per 1000 vs reference"), "{log}");
        let out: Value = serde_json::from_slice(&fs::read(d.join("build/v0/archaic/genome.json")).unwrap()).unwrap();
        let a = &out["individuals"]["Altai"];
        assert_eq!((&a["confident_letters"], &a["one_copy"], &a["both_copies"]), (&json!(4000), &json!(6), &json!(3)));
        assert_eq!((&a["per_1000_vs_reference"], &a["own_copies_differ_per_1000"]), (&json!(1.5), &json!(1.5)));
        assert_eq!(a["bins"]["21"], json!([[1000, 4, 1], [3000, 2, 2]]));
        assert_eq!(out["individuals"].as_object().unwrap().len(), 1, "an empty folder is not an individual");
        assert_eq!(out["pairs"].as_object().unwrap().keys().collect::<Vec<_>>(), ["Altai_vs_Denisova"]);
        let p = &out["pairs"]["Altai_vs_Denisova"];
        assert_eq!(p["per_1000"], json!({"Altai_vs_reference": 1.5, "Denisova_vs_reference": 2.0, "Altai_vs_Denisova": 1.25}));
        assert_eq!(p["own_copies_differ_per_1000"], json!({"Altai": 0.5, "Denisova": 1.0}));
        assert_eq!((&p["a"], &p["letters_compared"]), (&json!("Altai"), &json!(2000)));
        assert_eq!(out["provenance"]["code"]["script"], "evo build relatives");
        assert_eq!(out["provenance"]["inputs"].as_array().unwrap().len(), 4);

        put(&counts.join("Altai/1.tsv"), "1\t0\tmany\t0\t0\n");
        let e = run(Some(&counts), &d, &mut Vec::new()).unwrap_err();
        assert!(e.to_string().contains("column 3 is missing or not a number"), "{e}");
        assert!(run(Some(&d.join("nowhere")), &d, &mut Vec::new()).is_err());
        fs::remove_dir_all(&d).unwrap();
    }
}
