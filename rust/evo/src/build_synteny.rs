//! `evo build synteny`: which chimpanzee chromosome matches each stretch of every human chromosome
//! (was pipeline/build_synteny.py).
//!
//! Input: UCSC's human-chimpanzee alignment net, <data>/raw/ucsc/hg19.panTro6/hg19.panTro6.net.axt.gz (human hg19
//! is the reference, chimpanzee panTro6 the other genome), or the file named on the command line, gzipped or not.
//! Each block starts with a header line
//!   number  human-chrom  human-start  human-end  chimp-chrom  chimp-start  chimp-end  chimp-strand  score
//! followed by the two aligned sequences and a blank line. Only the header lines are read.
//!
//! Output: <build>/chimp/synteny.json with, per human chromosome and per window of 1,000,000 letters of it, the
//! number of human letters covered by blocks from each chimpanzee chromosome. <build> is <data>/build/v0.

use std::collections::BTreeMap;
use std::fs;
use std::io::{self, BufRead, BufReader, Read, Write};
use std::path::Path;

use serde_json::{json, Value};

use crate::build_calls::gunzip;
use crate::provenance;

const WINDOW: u64 = 1_000_000;
const HUMAN: [&str; 24] =
    ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15", "16", "17", "18", "19", "20", "21", "22", "X", "Y"];
pub const AXT: &str = "raw/ucsc/hg19.panTro6/hg19.panTro6.net.axt.gz";

/// human chromosome -> window -> chimpanzee chromosome -> letters
type Tally = BTreeMap<String, BTreeMap<u64, BTreeMap<String, u64>>>;

/// "chr2A" -> "2A"; None for unplaced pieces, mitochondria and alternative haplotypes.
fn plain(name: &str) -> Option<&str> {
    let n = name.strip_prefix("chr").unwrap_or(name);
    (!n.contains('_') && !matches!(n, "M" | "MT" | "Un")).then_some(n)
}

/// Adds one header line to `t`; any other line is passed over.
fn add(t: &mut Tally, line: &str) {
    let f: Vec<&str> = line.split_whitespace().collect();
    if f.len() != 9 || !f[0].bytes().all(|b| b.is_ascii_digit()) {
        return;
    }
    let (Some(h), Some(c)) = (plain(f[1]).filter(|h| HUMAN.contains(h)), plain(f[4])) else { return };
    let (Ok(first), Ok(e)) = (f[2].parse::<u64>(), f[3].parse::<u64>()) else { return };
    let mut s = first.saturating_sub(1); // axt is 1-based, inclusive
    let win = t.entry(h.to_string()).or_default();
    while s < e {
        // a block can cross window edges
        let w = s / WINDOW;
        let cut = e.min((w + 1) * WINDOW);
        *win.entry(w).or_default().entry(c.to_string()).or_default() += cut - s;
        s = cut;
    }
}

fn tally(text: impl Read) -> io::Result<Tally> {
    let mut t = Tally::new();
    let mut r = BufReader::with_capacity(1 << 20, text);
    let mut line = Vec::new();
    while r.read_until(b'\n', &mut line)? > 0 {
        if line.first().is_some_and(u8::is_ascii_digit) {
            add(&mut t, &String::from_utf8_lossy(&line));
        }
        line.clear();
    }
    Ok(t)
}

/// Largest first, then by name.
fn by_size(m: &BTreeMap<String, u64>) -> Vec<(&String, u64)> {
    let mut v: Vec<(&String, u64)> = m.iter().map(|(c, &n)| (c, n)).collect();
    v.sort_by(|a, b| b.1.cmp(&a.1).then(a.0.cmp(b.0)));
    v
}

fn summarise(t: &Tally) -> Value {
    let mut chroms = serde_json::Map::new();
    for h in HUMAN {
        let Some(win) = t.get(h).filter(|w| !w.is_empty()) else { continue };
        let n = win.keys().max().map_or(0, |m| m + 1);
        let empty = BTreeMap::new();
        let mut whole: BTreeMap<String, u64> = BTreeMap::new();
        let bins: Vec<Value> = (0..n)
            .map(|w| {
                let row = win.get(&w).unwrap_or(&empty);
                for (c, v) in row {
                    *whole.entry(c.clone()).or_default() += v;
                }
                json!(by_size(row).into_iter().map(|(c, v)| json!([c, v])).collect::<Vec<_>>())
            })
            .collect();
        let totals: serde_json::Map<String, Value> = by_size(&whole).into_iter().map(|(c, v)| (c.clone(), json!(v))).collect();
        chroms.insert(h.to_string(), json!({"windows": n, "bins": bins, "totals": totals}));
    }
    Value::Object(chroms)
}

/// Builds <data>/build/v0/chimp/synteny.json from `axt` (UCSC's file under <data> when None).
pub fn run(axt: Option<&Path>, data: &Path, log: &mut impl Write) -> io::Result<()> {
    let path = axt.map_or_else(|| data.join(AXT), Path::to_path_buf);
    if !path.exists() {
        return Err(io::Error::new(io::ErrorKind::NotFound, format!("{}: no such file", path.display())));
    }
    let t = if path.extension().is_some_and(|e| e == "gz") { gunzip(&path, false, tally)? } else { tally(fs::File::open(&path)?)? };
    let chromosomes = summarise(&t);
    let n = chromosomes.as_object().map_or(0, serde_json::Map::len);
    let out = json!({
        "built_utc": provenance::utc_now(),
        "source": "UCSC Genome Browser alignment net hg19.panTro6.net.axt.gz",
        "human": "hg19/GRCh37",
        "chimp": "panTro6 (Clint_PTRv2)",
        "window": WINDOW,
        "chromosomes": chromosomes,
        "provenance": provenance::record("evo build synteny", &[path], data)?,
    });
    let dest = data.join("build/v0/chimp");
    fs::create_dir_all(&dest)?;
    let part = dest.join("synteny.json.part");
    fs::write(&part, serde_json::to_string(&out).map_err(io::Error::other)?)?;
    fs::rename(&part, dest.join("synteny.json"))?;
    writeln!(log, "wrote {}: {n} human chromosomes", dest.join("synteny.json").display())
}

#[cfg(test)]
mod tests {
    use super::*;

    const TEST_AXT: &str = "##matrix=axtChain 16 90,-330
##gapPenalties=axtChain O=400 E=30
0 chr2 999001 1001000 chr2A 5 2004 + 1000
ACGT
ACGT

1 chr2 1500001 1500500 chr2B 1 500 - 100
ACGT
ACGT

2 chr1 1 3000000 chr1 1 3000000 + 5000
ACGT
ACGT

3 chrX 10 20 chrM 1 10 + 1
ACGT
ACGT

4 chr6_cox_hap2 1 50 chr6 1 50 + 1
ACGT
ACGT

5 chr3 x 10 chr3 1 10 + 1
";

    #[test]
    fn blocks_are_split_at_window_edges() {
        let t = tally(TEST_AXT.as_bytes()).unwrap();
        assert_eq!(t.keys().collect::<Vec<_>>(), ["1", "2"], "chrX matched only mitochondria; haplotypes and bad lines skipped");
        let two = &t["2"];
        assert_eq!(two[&0], BTreeMap::from([("2A".to_string(), 1000)]));
        assert_eq!(two[&1], BTreeMap::from([("2A".to_string(), 1000), ("2B".to_string(), 500)]));
        let s = summarise(&t);
        assert_eq!(s["2"], json!({"windows": 2, "bins": [[["2A", 1000]], [["2A", 1000], ["2B", 500]]], "totals": {"2A": 2000, "2B": 500}}));
        assert_eq!(s["1"]["windows"], 3);
        assert_eq!(s["1"]["bins"], json!([[["1", 1_000_000]], [["1", 1_000_000]], [["1", 1_000_000]]]));
        assert_eq!(plain("chrUn_NW_1"), None);
        assert_eq!(plain("2B"), Some("2B"));
    }

    #[test]
    fn writes_the_file_from_gzipped_or_plain_text() {
        let d = std::env::temp_dir().join(format!("evo-synteny-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        let gz = d.join(AXT);
        fs::create_dir_all(gz.parent().unwrap()).unwrap();
        fs::write(&gz, crate::gzip::gzip(TEST_AXT.as_bytes())).unwrap();
        let mut log = Vec::new();
        run(None, &d, &mut log).unwrap();
        assert!(String::from_utf8(log).unwrap().contains("2 human chromosomes"));
        let read = || -> Value { serde_json::from_slice(&fs::read(d.join("build/v0/chimp/synteny.json")).unwrap()).unwrap() };
        let out = read();
        assert_eq!((out["window"].as_u64(), out["human"].as_str()), (Some(1_000_000), Some("hg19/GRCh37")));
        assert_eq!(out["chromosomes"]["2"]["totals"], json!({"2A": 2000, "2B": 500}));
        assert_eq!(out["provenance"]["code"]["script"], "evo build synteny");
        assert_eq!(out["provenance"]["inputs"][0]["file"], AXT);

        let plain_text = d.join("a.net.axt");
        fs::write(&plain_text, TEST_AXT).unwrap();
        run(Some(&plain_text), &d, &mut Vec::new()).unwrap();
        assert_eq!(read()["chromosomes"], out["chromosomes"]);
        assert!(run(Some(&d.join("missing.axt")), &d, &mut Vec::new()).is_err());
        fs::remove_dir_all(&d).unwrap();
    }
}
