//! `evo build structures`: Protein Data Bank files into the small JSON the 3D protein view draws
//! (was pipeline/build_structures.py).
//!
//!   <data>/raw/pdb/<ID>.pdb  ->  <data>/build/v0/structures/<ID>.json
//!
//! Keeps one bead per building block (the alpha-carbon atom), the sequence, and each haem group as its iron atom
//! plus the direction its flat ring faces. Coordinates are in nanometres, centred on the first four chains (one
//! haemoglobin molecule). With --onto REF, the structure is first turned and moved so that its first four chains
//! lie as closely as possible on REF's (Horn's quaternion method), so the two can be blended in 3D. PDB entries
//! are released under CC0; the source entry is recorded in the output.
//!
//! The arithmetic is done in the same order as the Python step did, so the output is the same to the last digit.

use std::collections::BTreeMap;
use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};

use serde_json::{json, Value};

use crate::provenance;

type Xyz = [f64; 3];
/// chain -> (block number, one-letter code, alpha carbon)
type Chains = BTreeMap<String, Vec<(i64, char, Xyz)>>;
/// (chain, block number) -> atom name -> position
type Hemes = BTreeMap<(String, i64), BTreeMap<String, Xyz>>;

const THREE: [(&str, char); 20] = [
    ("ALA", 'A'),
    ("ARG", 'R'),
    ("ASN", 'N'),
    ("ASP", 'D'),
    ("CYS", 'C'),
    ("GLN", 'Q'),
    ("GLU", 'E'),
    ("GLY", 'G'),
    ("HIS", 'H'),
    ("ILE", 'I'),
    ("LEU", 'L'),
    ("LYS", 'K'),
    ("MET", 'M'),
    ("PHE", 'F'),
    ("PRO", 'P'),
    ("SER", 'S'),
    ("THR", 'T'),
    ("TRP", 'W'),
    ("TYR", 'Y'),
    ("VAL", 'V'),
];

fn bad(msg: impl Into<String>) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, msg.into())
}

/// Columns [a, b) of a fixed-column line, as much of them as the line has.
fn col(line: &str, a: usize, b: usize) -> &str {
    line.get(a.min(line.len())..b.min(line.len())).unwrap_or("")
}

/// Python's round(x, 3): to three decimals, exact halves to even, on the double's exact value.
fn round3(x: f64) -> f64 {
    format!("{x:.3}").parse().unwrap_or(x)
}

/// Python's sum(): from zero, left to right.
fn sum(xs: impl IntoIterator<Item = f64>) -> f64 {
    xs.into_iter().fold(0.0, |a, x| a + x)
}

fn parse(path: &Path) -> io::Result<(String, Chains, Hemes)> {
    let text = fs::read_to_string(path).map_err(|e| io::Error::new(e.kind(), format!("{}: {e}", path.display())))?;
    let (mut chains, mut hemes, mut title, mut models) = (Chains::new(), Hemes::new(), Vec::new(), 0);
    for line in text.lines() {
        let rec = col(line, 0, 6);
        if rec == "TITLE " {
            title.push(col(line, 10, 80).trim().to_string());
        } else if rec == "MODEL " {
            models += 1;
            if models > 1 {
                break;
            }
        } else if rec == "ATOM  " || rec == "HETATM" {
            let (name, res, ch, alt) = (col(line, 12, 16).trim(), col(line, 17, 20), col(line, 21, 22), col(line, 16, 17));
            let num: i64 =
                col(line, 22, 26).trim().parse().map_err(|_| bad(format!("{}: a bad block number in {line:?}", path.display())))?;
            if alt != " " && alt != "A" {
                continue;
            }
            let mut xyz = [0.0; 3];
            for (i, v) in xyz.iter_mut().enumerate() {
                let c: f64 = col(line, 30 + 8 * i, 38 + 8 * i)
                    .trim()
                    .parse()
                    .map_err(|_| bad(format!("{}: a bad coordinate in {line:?}", path.display())))?;
                *v = c / 10.0;
            }
            let one = THREE.iter().find(|(three, _)| *three == res).map(|(_, one)| *one);
            if let (true, Some(one)) = (rec == "ATOM  " && name == "CA", one) {
                chains.entry(ch.to_string()).or_default().push((num, one, xyz));
            } else if res == "HEM" && matches!(name, "FE" | "NA" | "NB" | "NC" | "ND") {
                hemes.entry((ch.to_string(), num)).or_default().insert(name.to_string(), xyz);
            }
        }
    }
    Ok((title.join(" "), chains, hemes))
}

/// The direction the flat ring of a haem faces, from its four nitrogen atoms.
fn normal(h: &BTreeMap<String, Xyz>) -> Xyz {
    let (a, b, c, d) = (h["NA"], h["NB"], h["NC"], h["ND"]);
    let u = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let v = [d[0] - b[0], d[1] - b[1], d[2] - b[2]];
    let n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    let len = sum(n.iter().map(|x| x * x)).sqrt();
    let len = if len == 0.0 { 1.0 } else { len };
    n.map(|x| round3(x / len))
}

/// The rotation and shift that best carry the points P onto the points Q (Horn 1987).
struct Fit {
    r: [[f64; 3]; 3],
    t: Xyz,
    rmsd: f64,
}

impl Fit {
    fn turn(&self, v: Xyz) -> Xyz {
        let r = &self.r;
        [0, 1, 2].map(|i| sum((0..3).map(|j| r[i][j] * v[j])))
    }

    fn apply(&self, v: Xyz) -> Xyz {
        let t = self.turn(v);
        [t[0] + self.t[0], t[1] + self.t[1], t[2] + self.t[2]]
    }
}

fn centre(points: &[Xyz]) -> Xyz {
    let n = points.len() as f64;
    [0, 1, 2].map(|i| sum(points.iter().map(|p| p[i])) / n)
}

fn superpose(p: &[Xyz], q: &[Xyz]) -> Fit {
    let (cp, cq) = (centre(p), centre(q));
    let s: [[f64; 3]; 3] = [0, 1, 2].map(|a| [0, 1, 2].map(|b| sum(p.iter().zip(q).map(|(p, q)| (p[a] - cp[a]) * (q[b] - cq[b])))));
    let [[xx, xy, xz], [yx, yy, yz], [zx, zy, zz]] = s;
    let n = [
        [xx + yy + zz, yz - zy, zx - xz, xy - yx],
        [yz - zy, xx - yy - zz, xy + yx, zx + xz],
        [zx - xz, xy + yx, -xx + yy - zz, yz + zy],
        [xy - yx, zx + xz, yz + zy, -xx - yy + zz],
    ];
    let shift = sum(n.iter().flatten().map(|v| v.abs()));
    let mut q4 = [1.0, 0.0, 0.0, 0.0];
    for _ in 0..2000 {
        // power iteration: the largest eigenvector of N is the best rotation
        q4 = [0, 1, 2, 3].map(|i| sum((0..4).map(|j| (if i == j { n[i][j] + shift } else { n[i][j] }) * q4[j])));
        let norm = sum(q4.iter().map(|v| v * v)).sqrt();
        q4 = q4.map(|v| v / norm);
    }
    let [a, b, c, d] = q4;
    let r = [
        [a * a + b * b - c * c - d * d, 2.0 * (b * c - a * d), 2.0 * (b * d + a * c)],
        [2.0 * (b * c + a * d), a * a - b * b + c * c - d * d, 2.0 * (c * d - a * b)],
        [2.0 * (b * d - a * c), 2.0 * (c * d + a * b), a * a - b * b - c * c + d * d],
    ];
    let mut fit = Fit { r, t: [0.0; 3], rmsd: 0.0 };
    let rc = fit.turn(cp);
    fit.t = [cq[0] - rc[0], cq[1] - rc[1], cq[2] - rc[2]];
    let squares = sum(p.iter().zip(q).map(|(p, q)| {
        let m = fit.apply(*p);
        sum((0..3).map(|i| (m[i] - q[i]) * (m[i] - q[i])))
    }));
    fit.rmsd = (squares / p.len() as f64).sqrt();
    fit
}

fn first_four(chains: &Chains) -> Vec<Xyz> {
    chains.values().take(4).flat_map(|c| c.iter().map(|&(_, _, xyz)| xyz)).collect()
}

/// Builds <data>/build/v0/structures/<id>.json from <data>/raw/pdb/<id>.pdb, laid onto `onto`'s if given.
pub fn build(id: &str, onto: Option<&str>, data: &Path, log: &mut impl Write) -> io::Result<()> {
    let pdb = |id: &str| data.join("raw/pdb").join(format!("{id}.pdb"));
    let mut inputs: Vec<PathBuf> = vec![pdb(id)];
    let (title, chains, hemes) = parse(&inputs[0])?;
    let mut first = first_four(&chains);
    let (mut fit, mut note) = (None, String::new()); // no fit: every point as it is
    if let Some(onto) = onto {
        inputs.push(pdb(onto));
        let reference = first_four(&parse(&inputs[1])?.1);
        if reference.len() != first.len() {
            return Err(bad(format!("{id} onto {onto}: the first four chains must match one to one")));
        }
        let f = superpose(&first, &reference);
        note = format!(" | laid onto {onto}, mismatch {:.2} nm", f.rmsd);
        fit = Some(f);
        first = reference;
    }
    let c = centre(&first);
    let place = |p: Xyz| {
        let m = fit.as_ref().map_or(p, |f| f.apply(p));
        [0, 1, 2].map(|i| round3(m[i] - c[i]))
    };
    let mut summary = Vec::new();
    let chains_out: Vec<Value> = chains
        .iter()
        .map(|(ch, blocks)| {
            let start = blocks[0].0;
            let seq: String = blocks.iter().map(|b| b.1).collect();
            let ca: Vec<f64> = blocks.iter().flat_map(|b| place(b.2)).collect();
            let mut v = json!({"id": ch, "start": start, "seq": seq, "ca": ca});
            // the block that differs in sickle-cell haemoglobin: number 6 of each beta chain
            let six = usize::try_from(6 - start).ok().and_then(|i| seq.chars().nth(i)).filter(|_| seq.starts_with("VHL"));
            let pos6 = six.map(|a| format!(" pos6={a}")).unwrap_or_default();
            if let Some(a) = six {
                v["pos6"] = json!(a.to_string());
            }
            summary.push(format!("{ch}:{}{pos6}", seq.len()));
            v
        })
        .collect();
    let hemes_out: Vec<Value> = hemes
        .iter()
        .filter(|(_, h)| ["FE", "NA", "NB", "NC", "ND"].iter().all(|k| h.contains_key(*k)))
        .map(|((ch, _), h)| json!({"chain": ch, "fe": place(h["FE"]), "normal": fit.as_ref().map_or(normal(h), |f| f.turn(normal(h))).map(round3)}))
        .collect();
    let out = json!({
        "source": format!("Protein Data Bank entry {id} (rcsb.org/structure/{id}), CC0"),
        "provenance": provenance::record("evo build structures", &inputs, data)?,
        "title": title,
        "chains": chains_out,
        "hemes": hemes_out,
    });
    let dest = data.join("build/v0/structures");
    fs::create_dir_all(&dest)?;
    let part = dest.join(format!("{id}.json.part"));
    fs::write(&part, serde_json::to_string(&out).map_err(io::Error::other)?)?;
    fs::rename(&part, dest.join(format!("{id}.json")))?;
    writeln!(log, "{id} {title} | {} | hemes {}{note}", summary.join(", "), out["hemes"].as_array().map_or(0, Vec::len))
}

#[cfg(test)]
mod tests {
    use super::*;

    /// One ATOM/HETATM line in PDB fixed columns (coordinates in angstroms).
    /// `at`: the block's three-letter name, its chain and its number.
    fn atom(rec: &str, serial: u32, name: &str, at: (&str, &str, i64), xyz: Xyz, alt: char) -> String {
        let ((res, chain, num), [x, y, z]) = (at, xyz);
        format!("{rec:<6}{serial:>5} {name:<4}{alt}{res:>3} {chain}{num:>4}    {x:8.3}{y:8.3}{z:8.3}  1.00  0.00\n")
    }

    // Alpha carbons, in angstroms. Chain A: 3 blocks; chain B starts VHL, as beta-globin does, so it gets pos6.
    type Blocks = &'static [(&'static str, i64, Xyz)];
    const CA: [(&str, Blocks); 2] = [
        ("A", &[("VAL", 1, [10.0, 0.0, 0.0]), ("LEU", 2, [0.0, 20.0, 0.0]), ("SER", 3, [0.0, 0.0, 30.0])]),
        (
            "B",
            &[
                ("VAL", 1, [5.0, 5.0, 0.0]),
                ("HIS", 2, [-5.0, 5.0, 2.0]),
                ("LEU", 3, [-5.0, -5.0, 4.0]),
                ("THR", 4, [5.0, -5.0, 6.0]),
                ("PRO", 5, [7.0, 1.0, -3.0]),
                ("GLU", 6, [1.0, 8.0, -6.0]),
                ("GLU", 7, [-2.0, 3.0, 9.0]),
            ],
        ),
    ];
    // A complete haem on chain A whose ring lies flat in the x-y plane.
    const HEME_A: [(&str, Xyz); 5] =
        [("FE", [1.0, 2.0, 3.0]), ("NA", [1.0, 0.0, 0.0]), ("NB", [0.0, 1.0, 0.0]), ("NC", [-1.0, 0.0, 0.0]), ("ND", [0.0, -1.0, 0.0])];

    fn turn_x(v: Xyz) -> Xyz {
        [v[0], -v[2], v[1]] // a quarter turn about the x axis
    }

    /// A small PDB file; `turn` and `shift` move every atom, to test laying one structure onto another.
    fn pdb_text(turn: fn(Xyz) -> Xyz, shift: Xyz, extra_chain: bool) -> String {
        let put = |v: Xyz| {
            let p = turn(v);
            [p[0] + shift[0], p[1] + shift[1], p[2] + shift[2]]
        };
        let mut s = String::from("TITLE     MADE-UP HAEMOGLOBIN                                                 \n");
        s += "TITLE    2 FOR TESTS                                                          \nMODEL        1\n";
        let mut n = 0;
        for (ch, residues) in CA {
            for &(res, num, xyz) in residues {
                s += &atom("ATOM", n + 1, "N", (res, ch, num), put(xyz), ' '); // not an alpha carbon: ignored
                s += &atom("ATOM", n + 2, "CA", (res, ch, num), put(xyz), ' ');
                n += 2;
            }
        }
        s += &atom("ATOM", 99, "CA", ("VAL", "A", 1), put([99.0; 3]), 'B'); // an alternative position B: skipped
        s += &atom("ATOM", 100, "CA", ("UNK", "A", 4), put([1.0; 3]), ' '); // not one of the 20: ignored
        if extra_chain {
            s += &atom("ATOM", 101, "CA", ("GLY", "C", 1), put([3.0; 3]), ' ');
        }
        for (name, xyz) in HEME_A {
            s += &atom("HETATM", 200, name, ("HEM", "A", 142), put(xyz), ' ');
        }
        s += &atom("HETATM", 210, "FE", ("HEM", "B", 147), put([0.0; 3]), ' '); // no ring atoms: left out
        s += &atom("HETATM", 211, "O", ("HOH", "B", 300), put([0.0; 3]), ' '); // water: ignored
        s += "ENDMDL\nMODEL        2\n";
        s += &atom("ATOM", 300, "CA", ("GLY", "A", 9), [50.0; 3], ' '); // second model: ignored
        s + "ENDMDL\nEND\n"
    }

    fn same(v: Xyz) -> Xyz {
        v
    }

    struct Dir(PathBuf);
    impl Dir {
        fn new(tag: &str) -> Dir {
            let d = std::env::temp_dir().join(format!("evo-structures-{tag}-{}", std::process::id()));
            let _ = fs::remove_dir_all(&d);
            fs::create_dir_all(d.join("raw/pdb")).unwrap();
            Dir(d)
        }
        fn write(&self, id: &str, text: &str) -> PathBuf {
            let p = self.0.join("raw/pdb").join(format!("{id}.pdb"));
            fs::write(&p, text).unwrap();
            p
        }
        fn build(&self, id: &str, onto: Option<&str>) -> (Value, String) {
            let mut log = Vec::new();
            build(id, onto, &self.0, &mut log).unwrap();
            let out = serde_json::from_slice(&fs::read(self.0.join(format!("build/v0/structures/{id}.json"))).unwrap()).unwrap();
            (out, String::from_utf8(log).unwrap())
        }
    }
    impl Drop for Dir {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.0);
        }
    }

    fn close(a: &Value, b: &[f64], places: i32) {
        let a: Vec<f64> = a.as_array().unwrap().iter().map(|v| v.as_f64().unwrap()).collect();
        assert_eq!(a.len(), b.len());
        for (x, y) in a.iter().zip(b) {
            assert!((x - y).abs() < 0.5 * 10f64.powi(-places), "{a:?} vs {b:?}");
        }
    }

    #[test]
    fn parse_reads_alpha_carbons_haems_and_title_from_the_first_model_only() {
        let d = Dir::new("parse");
        let (title, chains, hemes) = parse(&d.write("1ABC", &pdb_text(same, [0.0; 3], false))).unwrap();
        assert_eq!(title, "MADE-UP HAEMOGLOBIN FOR TESTS", "columns 9-10 of a TITLE line number the continuation");
        assert_eq!(chains.keys().collect::<Vec<_>>(), ["A", "B"]);
        assert_eq!(chains["A"].iter().map(|b| (b.0, b.1)).collect::<Vec<_>>(), [(1, 'V'), (2, 'L'), (3, 'S')]);
        assert_eq!(chains["A"][0].2, [1.0, 0.0, 0.0], "angstroms to nanometres");
        assert_eq!(hemes.keys().cloned().collect::<Vec<_>>(), [("A".to_string(), 142), ("B".to_string(), 147)]);
        assert_eq!(hemes[&("A".to_string(), 142)].len(), 5);

        let text = pdb_text(same, [0.0; 3], false);
        let no_models: String =
            text.split("ENDMDL").next().unwrap().lines().filter(|l| !l.starts_with("MODEL")).map(|l| format!("{l}\n")).collect();
        let (_, chains, hemes) = parse(&d.write("1XYZ", &no_models)).unwrap();
        assert_eq!((chains.len(), hemes.len()), (2, 2), "a file without models is read to the end");

        assert!(parse(&d.write("BAD1", "ATOM      1  CA  VAL A   x       1.000   0.000   0.000\n")).is_err());
        assert!(parse(&d.write("BAD2", "ATOM      1  CA  VAL A   1       1.000   0.000   zero\n")).is_err());
        assert!(parse(&d.0.join("raw/pdb/NONE.pdb")).is_err());
    }

    #[test]
    fn normal_of_a_flat_ring_and_of_a_degenerate_one() {
        let flat: BTreeMap<String, Xyz> = HEME_A.iter().map(|(k, v)| (k.to_string(), v.map(|c| c / 10.0))).collect();
        assert_eq!(normal(&flat), [0.0, 0.0, 1.0]);
        let point: BTreeMap<String, Xyz> = ["NA", "NB", "NC", "ND"].iter().map(|k| (k.to_string(), [0.0; 3])).collect();
        assert_eq!(normal(&point), [0.0, 0.0, 0.0], "no ring: no direction, and no division by zero");
    }

    #[test]
    fn build_writes_centred_chains_haems_and_the_sickle_position() {
        let d = Dir::new("build");
        d.write("2HHB", &pdb_text(same, [0.0; 3], false));
        let (out, log) = d.build("2HHB", None);
        assert!(out["source"].as_str().unwrap().contains("2HHB") && out["source"].as_str().unwrap().contains("CC0"));
        assert_eq!(out["title"], "MADE-UP HAEMOGLOBIN FOR TESTS");
        let (a, b) = (&out["chains"][0], &out["chains"][1]);
        assert_eq!((&a["id"], &a["start"], &a["seq"]), (&json!("A"), &json!(1), &json!("VLS")));
        assert_eq!((&b["id"], &b["seq"], &b["pos6"]), (&json!("B"), &json!("VHLTPEE"), &json!("E")));
        assert!(a.get("pos6").is_none());
        // centred on the mean of every alpha carbon of the first four chains
        let pts: Vec<Xyz> = CA.iter().flat_map(|(_, r)| r.iter().map(|b| b.2.map(|c| c / 10.0))).collect();
        let mean = centre(&pts);
        let want: Vec<f64> = [1.0, 0.0, 0.0, 0.0, 2.0, 0.0, 0.0, 0.0, 3.0].iter().enumerate().map(|(i, v)| v - mean[i % 3]).collect();
        close(&a["ca"], &want, 3);
        let all: Vec<f64> = [a, b].iter().flat_map(|c| c["ca"].as_array().unwrap().iter().map(|v| v.as_f64().unwrap())).collect();
        assert!((0..3).all(|i| all.iter().skip(i).step_by(3).sum::<f64>().abs() < 0.01), "the centre is at the origin");
        assert_eq!(out["hemes"].as_array().unwrap().len(), 1, "the haem without its ring atoms is left out");
        let h = &out["hemes"][0];
        assert_eq!((&h["chain"], &h["normal"]), (&json!("A"), &json!([0.0, 0.0, 1.0])));
        close(&h["fe"], &[0.1 - mean[0], 0.2 - mean[1], 0.3 - mean[2]], 3);
        assert!(log.starts_with("2HHB MADE-UP") && log.contains("A:3, B:7 pos6=E | hemes 1"), "{log}");
        assert_eq!(out["provenance"]["code"]["script"], "evo build structures");
    }

    #[test]
    fn onto_lays_a_turned_and_moved_copy_back_on_the_reference() {
        let d = Dir::new("onto");
        d.write("2HHB", &pdb_text(same, [0.0; 3], false));
        d.write("2HBS", &pdb_text(turn_x, [40.0, -10.0, 5.0], false));
        let (reference, _) = d.build("2HHB", None);
        let (moved, log) = d.build("2HBS", Some("2HHB"));
        assert!(log.contains("laid onto 2HHB, mismatch 0.00 nm"), "{log}");
        for (r, m) in reference["chains"].as_array().unwrap().iter().zip(moved["chains"].as_array().unwrap()) {
            assert_eq!(r["seq"], m["seq"]);
            close(&m["ca"], &r["ca"].as_array().unwrap().iter().map(|v| v.as_f64().unwrap()).collect::<Vec<_>>(), 2);
        }
        // the haem ring was turned with the atoms; laid back on, it faces the same way as the reference's
        close(&moved["hemes"][0]["normal"], &[0.0, 0.0, 1.0], 2);
        close(
            &moved["hemes"][0]["fe"],
            &reference["hemes"][0]["fe"].as_array().unwrap().iter().map(|v| v.as_f64().unwrap()).collect::<Vec<_>>(),
            2,
        );
        assert_eq!(moved["provenance"]["inputs"].as_array().unwrap().len(), 2);

        d.write("BAD", &pdb_text(same, [0.0; 3], true));
        let e = build("BAD", Some("2HHB"), &d.0, &mut Vec::new()).unwrap_err();
        assert!(e.to_string().contains("must match one to one"), "{e}");
    }

    #[test]
    fn superpose_of_a_pure_shift() {
        let p = [[0.0, 0.0, 0.0], [1.0, 0.0, 0.0], [0.0, 2.0, 0.0], [0.0, 0.0, 3.0]];
        let q = p.map(|[x, y, z]| [x + 1.0, y - 2.0, z + 0.5]);
        let fit = superpose(&p, &q);
        assert!(fit.rmsd < 1e-6);
        let t = fit.turn([1.0, 2.0, 3.0]);
        assert!(t.iter().zip([1.0, 2.0, 3.0]).all(|(a, b)| (a - b).abs() < 1e-6));
        assert!((fit.apply(p[3])[2] - 3.5).abs() < 1e-6);
    }

    #[test]
    fn superpose_recovers_a_known_turn_and_shift() {
        let p = [[1.0, 0.2, 0.0], [0.0, 1.5, 0.3], [-0.7, 0.1, 1.1], [0.4, -0.9, -0.5], [2.0, 1.0, -1.0]];
        let a: f64 = 0.7;
        let r = [[a.cos(), -a.sin(), 0.0], [a.sin(), a.cos(), 0.0], [0.0, 0.0, 1.0]];
        let t = [0.5, -2.0, 3.0];
        let q = p.map(|v| [0, 1, 2].map(|i| sum((0..3).map(|j| r[i][j] * v[j])) + t[i]));
        let fit = superpose(&p, &q);
        assert!(fit.rmsd < 1e-6);
        for (v, w) in p.iter().zip(&q) {
            assert!(fit.apply(*v).iter().zip(w).all(|(x, y)| (x - y).abs() < 1e-6));
        }
    }
}
