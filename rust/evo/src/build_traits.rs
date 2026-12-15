//! `evo build traits`: a few letters linked to how people look or live, read in the archaic genomes, the chimpanzee
//! and the 2,504 living people of 1000 Genomes (issue #58).
//!
//! Everything is on hg19/GRCh37, which all of them share. A site with a dbSNP id is found by that id in the
//! 1000 Genomes VCF near the position written below, so a wrong position is an error, not a wrong answer; the
//! VCF row gives the exact position, both letters and how common each is per continent. A site without an id
//! (MC1R R307G, never seen in living people) is given by its exact position and the reference letter expected
//! there, which is checked against the archaic VCF's own reference letter.
//!
//! What the letters mean, and how sure anyone is, is teaching text on the site, not data here.
//!
//! Input:  <data>/raw/1000genomes/phase3/ALL.chr<C>...genotypes.vcf.gz (+ .tbi),
//!         <data>/raw/mpi-eva/VCF/<WHO>/chr<C>_mq25_mapab100.vcf.gz (+ .tbi), <data>/build/v0/three/chimp/<C>.bin
//! Output: <data>/build/v0/three/traits.json

use crate::build_archaic::{call, vcf_region};
use crate::provenance;
use serde_json::{json, Value};
use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};

/// One letter to read: an id for the site, the gene, the dbSNP id (or none), the hg19 chromosome and position
/// (exact without an id; within SEARCH of the truth with one), the letter the trait is about, and without an id
/// the hg19 reference letter expected at the position.
#[derive(Clone, Debug, PartialEq)]
pub struct Trait {
    pub id: String,
    pub gene: String,
    pub rsid: Option<String>,
    pub chrom: String,
    pub pos: i64,
    pub letter: u8,
    pub reference: Option<u8>,
}

/// How far from the given position an id is looked for.
const SEARCH: i64 = 2_000;
/// Archaic calls below this genotype quality are reported, but marked unsure.
const MIN_GQ: f64 = 30.0;
/// The archaic genomes read.
const WHO: [&str; 2] = ["Altai", "Denisova"];
/// The 1000 Genomes continental groups, as the VCF's INFO names them.
const CONTINENTS: [&str; 6] = ["AF", "AFR_AF", "AMR_AF", "EAS_AF", "EUR_AF", "SAS_AF"];

type Row = (&'static str, &'static str, Option<&'static str>, &'static str, i64, u8, Option<u8>);

const TRAITS: [Row; 6] = [
    // the main variant behind blue eyes today (Eiberg et al. 2008; Sturm et al. 2008)
    ("eyes", "HERC2", Some("rs12913832"), "15", 28_365_618, b'G', None),
    // SLC24A5 Ala111Thr: lighter skin (Lamason et al. 2005); the reference carries the light letter, A
    ("skin1", "SLC24A5", Some("rs1426654"), "15", 48_426_484, b'A', None),
    // SLC45A2 Leu374Phe: lighter skin and hair (Graf et al. 2005)
    ("skin2", "SLC45A2", Some("rs16891982"), "5", 33_951_693, b'G', None),
    // MC1R Arg307Gly, c.919A>G, found in two Neandertals (Lalueza-Fox et al. 2007); MC1R is on the forward strand
    ("red", "MC1R", None, "16", 89_986_585, b'G', Some(b'A')),
    // the lactase gene stays on in adults: -13910 C>T upstream of LCT, inside MCM6 (Enattah et al. 2002)
    ("milk", "LCT", Some("rs4988235"), "2", 136_608_646, b'A', None),
    // TAS2R38 Ala49Pro: the proline (G on the forward strand) is the tasting form (Kim et al. 2003)
    ("bitter", "TAS2R38", Some("rs713598"), "7", 141_673_345, b'G', None),
];

/// The name the site uses for a continent: AFR for AFR_AF, ALL for AF, everyone.
fn group(k: &str) -> String {
    if k == "AF" {
        "ALL".into()
    } else {
        k.trim_end_matches("_AF").into()
    }
}

/// The sites built when no list is given.
pub fn default_traits() -> Vec<Trait> {
    TRAITS
        .iter()
        .map(|&(id, gene, rsid, chrom, pos, letter, reference)| Trait {
            id: id.into(),
            gene: gene.into(),
            rsid: rsid.map(String::from),
            chrom: chrom.into(),
            pos,
            letter,
            reference,
        })
        .collect()
}

/// A site list from a JSON file: `[{"id", "gene", "rsid" (or null), "chrom", "pos", "letter", "reference"?}, ...]`.
pub fn read_traits(path: &Path) -> io::Result<Vec<Trait>> {
    let fail = |why: &str| bad(format!("{}: {why}", path.display()));
    let v: Value = serde_json::from_str(&fs::read_to_string(path)?).map_err(|e| fail(&e.to_string()))?;
    let letter = |v: &Value, k: &str| -> io::Result<Option<u8>> {
        match &v[k] {
            Value::Null => Ok(None),
            Value::String(s) if s.len() == 1 && "ACGT".contains(s.as_str()) => Ok(Some(s.as_bytes()[0])),
            other => Err(fail(&format!("{k}: expected one of A, C, G, T, found {other}"))),
        }
    };
    let string = |v: &Value, k: &str| v[k].as_str().map(String::from).ok_or_else(|| fail(&format!("{k}: expected text")));
    v.as_array()
        .ok_or_else(|| fail("expected a list of sites"))?
        .iter()
        .map(|t| {
            Ok(Trait {
                id: string(t, "id")?,
                gene: string(t, "gene")?,
                rsid: if t["rsid"].is_null() { None } else { Some(string(t, "rsid")?) },
                chrom: string(t, "chrom")?,
                pos: t["pos"].as_i64().ok_or_else(|| fail("pos: expected a whole number"))?,
                letter: letter(t, "letter")?.ok_or_else(|| fail("letter: missing"))?,
                reference: letter(t, "reference")?,
            })
        })
        .collect()
}

fn bad(msg: impl Into<String>) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, msg.into())
}

fn text(b: &[u8]) -> String {
    String::from_utf8_lossy(b).into_owned()
}

/// A 1000 Genomes row for one id: exact position, reference letter, other letter, and the other letter's
/// frequency per continent (CONTINENTS order: everyone, then the five continents).
#[derive(Debug, PartialEq)]
pub struct People {
    pub pos: i64,
    pub reference: u8,
    pub alt: u8,
    pub freq: Vec<f64>,
}

/// Parses the fields of a 1000 Genomes row, if it is the row of `rsid` and a single-letter, two-letter site.
pub fn people_row(c: &[&[u8]], rsid: &str) -> io::Result<Option<People>> {
    if c.len() < 8 || c[2].split(|&b| b == b';').all(|id| id != rsid.as_bytes()) {
        return Ok(None);
    }
    let (r, a) = (c[3], c[4]);
    if r.len() != 1 || a.len() != 1 {
        return Err(bad(format!("{rsid}: expected one letter against one, found {} and {}", text(r), text(a))));
    }
    let info: Vec<(&[u8], &[u8])> =
        c[7].split(|&b| b == b';').filter_map(|kv| kv.iter().position(|&b| b == b'=').map(|i| (&kv[..i], &kv[i + 1..]))).collect();
    let freq = CONTINENTS
        .iter()
        .map(|k| {
            let v = info.iter().find(|(name, _)| *name == k.as_bytes()).map(|(_, v)| text(v));
            v.as_deref().and_then(|v| v.parse::<f64>().ok()).ok_or_else(|| bad(format!("{rsid}: no {k} in INFO")))
        })
        .collect::<io::Result<Vec<f64>>>()?;
    let pos = std::str::from_utf8(c[1]).ok().and_then(|s| s.parse().ok()).ok_or_else(|| bad(format!("{rsid}: a bad position")))?;
    Ok(Some(People { pos, reference: r[0], alt: a[0], freq }))
}

/// The two letters of an archaic call, from its genotype (0 is the reference, 1 the first other letter).
pub fn letters(reference: u8, alt: &[u8], gt: &[u8]) -> Option<[u8; 2]> {
    let alts: Vec<u8> = alt.split(|&b| b == b',').filter_map(|a| (a.len() == 1 && a[0] != b'.').then_some(a[0])).collect();
    let pick = |g: &[u8]| -> Option<u8> {
        match g {
            b"0" => Some(reference),
            _ => std::str::from_utf8(g).ok()?.parse::<usize>().ok().filter(|&i| i >= 1).and_then(|i| alts.get(i - 1).copied()),
        }
    };
    let mut gs = gt.split(|&b| b == b'/' || b == b'|');
    let (a, b) = (pick(gs.next()?)?, pick(gs.next()?)?);
    Some(if a <= b { [a, b] } else { [b, a] })
}

fn vcf_1000g(data: &Path, chrom: &str) -> PathBuf {
    data.join(format!("raw/1000genomes/phase3/ALL.chr{chrom}.phase3_shapeit2_mvncall_integrated_v5a.20130502.genotypes.vcf.gz"))
}

fn vcf_archaic(data: &Path, who: &str, chrom: &str) -> PathBuf {
    data.join(format!("raw/mpi-eva/VCF/{who}/chr{chrom}_mq25_mapab100.vcf.gz"))
}

fn with_tbi(p: PathBuf) -> [PathBuf; 2] {
    let mut t = p.clone().into_os_string();
    t.push(".tbi");
    [p, t.into()]
}

/// One trait's letters in everyone, as the site reads them.
fn build_one(t: &Trait, data: &Path) -> io::Result<Value> {
    // living people: the row of the id, or, for a site without one, whatever 1000 Genomes has at the position
    let mut found: Option<People> = None;
    let (from, to) = if t.rsid.is_some() { (t.pos - SEARCH, t.pos + SEARCH) } else { (t.pos - 1, t.pos) };
    vcf_region(&vcf_1000g(data, &t.chrom), from, to, |pos, c| {
        if found.is_none() {
            if let Some(id) = &t.rsid {
                found = people_row(c, id)?;
            } else if pos == t.pos && c[3].len() == 1 && c[4] == [t.letter] {
                found = people_row(c, &text(c[2]))?;
            }
        }
        Ok(())
    })?;
    let pos = match (&found, &t.rsid) {
        (Some(p), _) => p.pos,
        (None, Some(id)) => return Err(bad(format!("{}: {id} not found within {SEARCH} letters of {}:{}", t.id, t.chrom, t.pos))),
        (None, None) => t.pos,
    };
    // the reference letter, from the archaic VCF (it has a row at every called letter, with the reference)
    let mut archaic = serde_json::Map::new();
    let mut reference = found.as_ref().map(|p| p.reference);
    for who in WHO {
        let mut got = None;
        vcf_region(&vcf_archaic(data, who, &t.chrom), pos - 1, pos, |_, c| {
            got = Some((call(c)?, c[3][0]));
            Ok(())
        })?;
        let v = match got {
            Some((c, r)) => {
                if *reference.get_or_insert(r) != r {
                    return Err(bad(format!(
                        "{}: {who}'s VCF has {} as the reference letter, 1000 Genomes {}",
                        t.id,
                        r as char,
                        reference.unwrap() as char
                    )));
                }
                match letters(c.reference, &c.alt, &c.gt) {
                    Some(l) => json!({"letters": text(&l), "dp": c.dp, "gq": c.gq.round_ties_even() as i64, "sure": c.gq >= MIN_GQ}),
                    None => Value::Null,
                }
            }
            None => Value::Null, // not called: the letter could not be read with confidence
        };
        archaic.insert(who.to_string(), v);
    }
    let reference = reference.ok_or_else(|| bad(format!("{}: no reference letter at {}:{pos}", t.id, t.chrom)))?;
    if let Some(want) = t.reference {
        if want != reference {
            return Err(bad(format!("{}: expected {} at {}:{pos}, the reference has {}", t.id, want as char, t.chrom, reference as char)));
        }
    }
    // how common the trait's letter is today, per continent
    let people: Value = match &found {
        Some(p) if t.letter == p.alt => CONTINENTS.iter().zip(&p.freq).map(|(k, &f)| (group(k), json!(f))).collect(),
        Some(p) if t.letter == p.reference => {
            CONTINENTS.iter().zip(&p.freq).map(|(k, &f)| (group(k), json!(((1.0 - f) * 1e4).round() / 1e4))).collect()
        }
        Some(p) => {
            return Err(bad(format!(
                "{}: the trait letter {} is neither {} nor {}",
                t.id, t.letter as char, p.reference as char, p.alt as char
            )))
        }
        None if t.letter == reference => {
            return Err(bad(format!("{}: the trait letter is the reference letter, but 1000 Genomes has no row", t.id)))
        }
        None => CONTINENTS.iter().map(|k| (group(k), json!(0.0))).collect(), // not seen in 2,504 people
    };
    let chimp = fs::read(data.join(format!("build/v0/three/chimp/{}.bin", t.chrom)))?;
    let chimp = chimp.get((pos - 1) as usize).copied().filter(u8::is_ascii_alphabetic).map(|c| text(&[c]));
    Ok(json!({
        "id": t.id, "gene": t.gene, "rsid": t.rsid, "chrom": t.chrom, "pos": pos, "ref": text(&[reference]),
        "letter": text(&[t.letter]), "chimp": chimp, "people": people, "archaic": archaic,
    }))
}

/// Builds <data>/build/v0/three/traits.json.
pub fn run(traits: &[Trait], data: &Path, log: &mut impl Write) -> io::Result<()> {
    let mut sites = Vec::new();
    let mut inputs: Vec<PathBuf> = Vec::new();
    for t in traits {
        let v = build_one(t, data)?;
        let a = |who: &str| v["archaic"][who]["letters"].as_str().unwrap_or("not read").to_string();
        writeln!(
            log,
            "   ok {} ({} {}): {}:{} ref {}, trait letter {}, chimp {}, Altai {}, Denisova {}, living {}",
            t.id,
            t.gene,
            t.rsid.as_deref().unwrap_or("-"),
            t.chrom,
            v["pos"],
            v["ref"].as_str().unwrap_or("?"),
            t.letter as char,
            v["chimp"].as_str().unwrap_or("-"),
            a("Altai"),
            a("Denisova"),
            v["people"]["ALL"],
        )?;
        sites.push(v);
        inputs.extend(with_tbi(vcf_1000g(data, &t.chrom)));
        for who in WHO {
            inputs.extend(with_tbi(vcf_archaic(data, who, &t.chrom)));
        }
        inputs.push(data.join(format!("build/v0/three/chimp/{}.bin", t.chrom)));
    }
    let out = data.join("build/v0/three");
    fs::create_dir_all(&out)?;
    let doc = json!({
        "reference": "hg19/GRCh37",
        "sites": sites,
        "provenance": provenance::record("evo build traits", &inputs, data)?,
    });
    fs::write(out.join("traits.json"), serde_json::to_string_pretty(&doc).map_err(io::Error::other)?)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fields(line: &str) -> Vec<&[u8]> {
        line.as_bytes().split(|&b| b == b'\t').collect()
    }

    #[test]
    fn reads_the_row_of_an_id_and_its_frequencies() {
        let info = "AC=1;AF=0.2;AN=2;EAS_AF=0.1;AMR_AF=0.2;AFR_AF=0.3;EUR_AF=0.4;SAS_AF=0.5;VT=SNP";
        let line = format!("15\t100\trs1;rs9\tA\tG\t100\tPASS\t{info}\tGT\t0|1");
        let p = people_row(&fields(&line), "rs9").unwrap().unwrap();
        assert_eq!(p, People { pos: 100, reference: b'A', alt: b'G', freq: vec![0.2, 0.3, 0.2, 0.1, 0.4, 0.5] });
        assert_eq!(people_row(&fields(&line), "rs2").unwrap(), None);
    }

    #[test]
    fn refuses_rows_that_are_not_one_letter_against_one() {
        let line = "15\t100\trs1\tA\tG,T\t100\tPASS\tAF=0.1\tGT\t0|1";
        assert!(people_row(&fields(line), "rs1").is_err());
        let line = "15\t100\trs1\tA\tG\t100\tPASS\tAF=0.1\tGT\t0|1"; // no continents
        assert!(people_row(&fields(line), "rs1").is_err());
    }

    #[test]
    fn reads_a_site_list() {
        let dir = std::env::temp_dir().join(format!("evo-traits-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let f = dir.join("sites.json");
        fs::write(&f, r#"[{"id":"x","gene":"G","rsid":null,"chrom":"1","pos":5,"letter":"G","reference":"A"}]"#).unwrap();
        let t = read_traits(&f).unwrap();
        assert_eq!((t[0].letter, t[0].reference, t[0].rsid.clone()), (b'G', Some(b'A'), None));
        fs::write(&f, r#"[{"id":"x","gene":"G","rsid":"rs1","chrom":"1","pos":5,"letter":"GA"}]"#).unwrap();
        assert!(read_traits(&f).is_err());
        fs::remove_dir_all(&dir).unwrap();
        assert_eq!(default_traits().len(), 6);
    }

    #[test]
    fn reads_genotypes_as_two_sorted_letters() {
        assert_eq!(letters(b'A', b".", b"0/0"), Some([b'A', b'A']));
        assert_eq!(letters(b'G', b"A", b"1/0"), Some([b'A', b'G']));
        assert_eq!(letters(b'G', b"A,T", b"2|2"), Some([b'T', b'T']));
        assert_eq!(letters(b'G', b".", b"./."), None);
        assert_eq!(letters(b'G', b"A", b"3/0"), None);
    }

    // ----- the whole step, on made-up genomes of chromosome 1 -----

    use crate::build_archaic::tests::write_vcf;

    const PEOPLE: &str = "AF=0.25;EAS_AF=0.1;AMR_AF=0.2;AFR_AF=0.3;EUR_AF=0.4;SAS_AF=0.5";

    fn archaic_row(pos: i64, reference: &str, alt: &str, sample: &str) -> String {
        format!("1\t{pos}\t.\t{reference}\t{alt}\t.\tPASS\t.\tGT:DP:GQ\t{sample}")
    }

    /// A data folder: 1000 Genomes has rs1 at 100 (A, G) and rs2 at 150 (two letters against one); the Altai
    /// Neandertal reads G G at 100 and C at 200; the Denisovan A at 100 and C T, unsure, at 200, and nothing at 150.
    fn folder(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("evo-traits-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        write_vcf(
            &vcf_1000g(&d, "1"),
            &[format!("1\t100\trs1\tA\tG\t100\tPASS\t{PEOPLE}\tGT\t0|1"), format!("1\t150\trs2\tAT\tA\t100\tPASS\t{PEOPLE}\tGT\t0|1")],
            3000,
            None,
        );
        write_vcf(
            &vcf_archaic(&d, "Altai", "1"),
            &[archaic_row(100, "A", "G", "1/1:20:60"), archaic_row(200, "C", ".", "0/0:20:60")],
            3000,
            None,
        );
        write_vcf(
            &vcf_archaic(&d, "Denisova", "1"),
            &[archaic_row(100, "A", ".", "0/0:20:60"), archaic_row(200, "C", "T", "0/1:8:20")],
            3000,
            None,
        );
        fs::create_dir_all(d.join("build/v0/three/chimp")).unwrap();
        fs::write(d.join("build/v0/three/chimp/1.bin"), [b'A'; 300]).unwrap();
        d
    }

    fn site(rsid: Option<&str>, pos: i64, letter: u8, reference: Option<u8>) -> Trait {
        Trait { id: "t".into(), gene: "G".into(), rsid: rsid.map(String::from), chrom: "1".into(), pos, letter, reference }
    }

    #[test]
    fn builds_every_site_from_its_id_or_its_position() {
        let d = folder("ok");
        let mut log = Vec::new();
        run(&[site(Some("rs1"), 110, b'A', None), site(None, 200, b'T', Some(b'C'))], &d, &mut log).unwrap();
        let v: Value = serde_json::from_str(&fs::read_to_string(d.join("build/v0/three/traits.json")).unwrap()).unwrap();
        let (x, y) = (&v["sites"][0], &v["sites"][1]);
        assert_eq!(
            (&x["pos"], &x["ref"], &x["chimp"], &x["archaic"]["Altai"]["letters"]),
            (&json!(100), &json!("A"), &json!("A"), &json!("GG"))
        );
        assert_eq!(x["people"], json!({"ALL": 0.75, "AFR": 0.7, "AMR": 0.8, "EAS": 0.9, "EUR": 0.6, "SAS": 0.5}));
        assert_eq!(y["people"]["ALL"], json!(0.0));
        assert_eq!(y["archaic"]["Denisova"], json!({"letters": "CT", "dp": 8, "gq": 20, "sure": false}));
        assert!(String::from_utf8(log).unwrap().contains("ok t (G rs1): 1:100 ref A, trait letter A, chimp A, Altai GG, Denisova AA"));
        fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn a_site_that_cannot_be_read_says_so() {
        let d = folder("unread");
        let v = build_one(&site(None, 250, b'G', None), &d);
        assert!(v.unwrap_err().to_string().contains("no reference letter at 1:250"));
        fs::write(d.join("build/v0/three/chimp/1.bin"), b"A").unwrap(); // a chimpanzee file that ends before the site
        let v = build_one(&site(None, 200, b'T', None), &d).unwrap();
        assert_eq!((&v["chimp"], &v["archaic"]["Altai"]["letters"]), (&Value::Null, &json!("CC")));
        fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn refuses_a_wrong_place_or_letter() {
        let d = folder("bad");
        let err = |t: Trait| build_one(&t, &d).unwrap_err().to_string();
        assert!(err(site(Some("rs9"), 100, b'G', None)).contains("rs9 not found"));
        assert!(err(site(Some("rs2"), 150, b'A', None)).contains("one letter against one"));
        assert!(err(site(Some("rs1"), 100, b'T', None)).contains("neither A nor G"));
        assert!(err(site(None, 200, b'T', Some(b'G'))).contains("expected G at 1:200"));
        assert!(err(site(None, 200, b'C', None)).contains("1000 Genomes has no row"));
        // the archaic VCF disagreeing with 1000 Genomes about the reference letter
        write_vcf(&vcf_archaic(&d, "Altai", "1"), &[archaic_row(100, "C", ".", "0/0:20:60")], 3000, None);
        assert!(err(site(Some("rs1"), 100, b'G', None)).contains("Altai's VCF has C"));
        fs::remove_dir_all(&d).unwrap();
    }
}
