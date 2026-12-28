//! `evo family PROTEINS.fa ROOT`: one gene family as a tree, for the chapter "Which hormone came first?".
//!
//! Every two proteins are compared over their best local alignment (protein.rs), positions with a gap left
//! out. The share that differs, p, becomes a distance that allows for repeated changes at one position
//! (Kimura 1983: -ln(1 - p - p^2/5)), and neighbour joining (Saitou and Nei 1987) turns the distances into a
//! tree. ROOT names a protein known to have split off before all the others; the tree hangs from it.
//!
//! Neighbour joining always gives a fully resolved tree, however weak the evidence for one split is, so a page
//! must say which splits it relies on. Input: a FASTA file, `>id description`. Output: JSON.

use crate::matches::read_fasta;
use crate::protein::align_rows;
use serde_json::{json, Map, Value};
use std::fs;
use std::io::{self, Write};
use std::path::Path;

/// Letters from the start of each protein that the output repeats. The page's file is cut to begin at the part
/// that grips DNA, which is about this long in every receptor of the family.
const START: usize = 66;

fn bad(message: String) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, message)
}

/// Kimura's distance for a share `p` of positions that differ; None where the formula has no answer.
fn distance(p: f64) -> Option<f64> {
    let left = 1.0 - p - 0.2 * p * p;
    (left > 0.0).then(|| -left.ln())
}

/// Joins `n` leaves (0..n) by neighbour joining. Returns each node's neighbours; joints follow the leaves.
fn join(n: usize, leaf: impl Fn(usize, usize) -> f64) -> Vec<Vec<usize>> {
    let mut d: Vec<Vec<f64>> = (0..n).map(|i| (0..n).map(|j| leaf(i, j)).collect()).collect();
    let mut links: Vec<Vec<usize>> = vec![Vec::new(); n];
    let mut open: Vec<usize> = (0..n).collect();
    while open.len() > 3 {
        let total: Vec<f64> = open.iter().map(|&i| open.iter().map(|&j| d[i][j]).sum()).collect();
        let (mut best, mut pair) = (f64::INFINITY, (0, 1));
        for x in 0..open.len() {
            for y in x + 1..open.len() {
                let q = (open.len() - 2) as f64 * d[open[x]][open[y]] - total[x] - total[y];
                if q < best {
                    (best, pair) = (q, (x, y));
                }
            }
        }
        let (a, b) = (open[pair.0], open[pair.1]);
        let joint = links.len();
        let to: Vec<f64> = (0..joint).map(|c| (d[a][c] + d[b][c] - d[a][b]) / 2.0).collect();
        for (row, &x) in d.iter_mut().zip(&to) {
            row.push(x);
        }
        d.push([to, vec![0.0]].concat());
        links.push(vec![a, b]);
        links[a].push(joint);
        links[b].push(joint);
        open.retain(|&c| c != a && c != b);
        open.push(joint);
    }
    // The last two or three meet at one point.
    let centre = links.len();
    for &c in &open {
        links[c].push(centre);
    }
    links.push(open);
    links
}

/// The part of the tree seen from `node` when arriving from `from`: a name, or a list of branches.
fn hang(links: &[Vec<usize>], ids: &[String], node: usize, from: usize) -> Value {
    match ids.get(node) {
        Some(id) => json!(id),
        None => links[node].iter().filter(|&&c| c != from).map(|&c| hang(links, ids, c, node)).collect(),
    }
}

pub fn run(path: &Path, root: &str, out: &mut impl Write) -> io::Result<()> {
    let p = read_fasta(path)?;
    let top = p.ids.iter().position(|id| id == root).ok_or_else(|| bad(format!("{}: no protein called {root}", path.display())))?;
    if p.ids.len() < 3 {
        return Err(bad(format!("{}: a tree needs at least three proteins", path.display())));
    }
    let text = fs::read_to_string(path)?;
    let mut proteins = Map::new();
    for record in text.split('>').skip(1) {
        let (head, letters) = record.split_once('\n').unwrap_or((record, ""));
        let (id, about) = head.trim().split_once(' ').unwrap_or((head.trim(), ""));
        let letters: String = letters.split_whitespace().collect();
        let start = letters.get(..START).unwrap_or(&letters);
        proteins.insert(id.into(), json!({"about": about, "letters": letters.len(), "start": start}));
    }
    let n = p.ids.len();
    if proteins.len() != n {
        return Err(bad(format!("{}: two proteins share a name", path.display())));
    }
    let mut far = vec![vec![0.0; n]; n];
    let mut pairs = Vec::new();
    for (i, j) in (1..n).flat_map(|j| (0..j).map(move |i| (i, j))) {
        let al = align_rows(&p.seqs[i], &p.seqs[j]);
        let (a, b) = al.rows.unwrap_or_default();
        let compared = a.bytes().zip(b.bytes()).filter(|&(x, y)| x != b'-' && y != b'-').count();
        let differ = 1.0 - al.identical as f64 / compared.max(1) as f64;
        let d = distance(differ).ok_or_else(|| bad(format!("{} and {} are too different to compare", p.ids[i], p.ids[j])))?;
        (far[i][j], far[j][i]) = (d, d);
        pairs.push(json!([p.ids[i], p.ids[j], al.identical, compared]).to_string());
    }
    let links = join(n, |i, j| far[i][j]);
    let tree = hang(&links, &p.ids, links[top][0], top);
    writeln!(
        out,
        "{{\n\"method\": \"Smith-Waterman (BLOSUM62, gaps 11/1), gaps left out; Kimura 1983 distances; neighbour joining\",\n\"root\": {},",
        json!(root)
    )?;
    let rows: Vec<String> = proteins.iter().map(|(id, v)| format!("{}: {v}", json!(id))).collect();
    writeln!(out, "\"proteins\": {{\n{}\n}},\n\"pairs\": [\n{}\n],", rows.join(",\n"), pairs.join(",\n"))?;
    writeln!(out, "\"tree\": {tree}\n}}")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn distances_grow_faster_than_the_differences() {
        assert_eq!(distance(0.0), Some(0.0));
        assert!(distance(0.5).unwrap() > 0.5);
        assert_eq!(distance(0.9), None);
    }

    /// The additive distances of a known tree, ((0,1),2,(3,4)), must give that tree back.
    #[test]
    fn neighbour_joining_recovers_a_known_tree() {
        const D: [[f64; 5]; 5] =
            [[0., 5., 9., 9., 8.], [5., 0., 10., 10., 9.], [9., 10., 0., 8., 7.], [9., 10., 8., 0., 3.], [8., 9., 7., 3., 0.]];
        let links = join(5, |i, j| D[i][j]);
        let ids: Vec<String> = ["a", "b", "c", "d", "e"].map(String::from).to_vec();
        // Seen from c, a joins b and d joins e.
        let tree = hang(&links, &ids, links[2][0], 2).to_string();
        assert!(tree.contains("[\"a\",\"b\"]") && tree.contains("[\"d\",\"e\"]"), "{tree}");
    }

    fn family(name: &str, text: &str, root: &str) -> io::Result<Value> {
        let path = std::env::temp_dir().join(format!("evo-family-{name}-{}.fa", std::process::id()));
        fs::write(&path, text)?;
        let mut out = Vec::new();
        let done = run(&path, root, &mut out);
        fs::remove_file(&path)?;
        done.map(|()| serde_json::from_slice(&out).unwrap())
    }

    #[test]
    fn a_family_is_counted_and_hung_from_its_root() {
        let v = family(
            "good",
            ">a P1 Homo sapiens\nMKVLAWHHEDRSTPQWERTY\n>b P2\nMKVLAWHHEDRSTPQWERTF\n>c\nMKVLSWHKEDKSTPQWDRTY\n>far\nMRVLSWHKQDKSAPQWDKSY\n",
            "far",
        )
        .unwrap();
        assert_eq!(v["root"], "far");
        assert_eq!(v["proteins"]["a"], json!({"about": "P1 Homo sapiens", "letters": 20, "start": "MKVLAWHHEDRSTPQWERTY"}));
        assert_eq!(v["pairs"][0], json!(["a", "b", 19, 20]));
        assert_eq!(v["pairs"].as_array().unwrap().len(), 6);
        assert_eq!(v["tree"], json!(["c", ["a", "b"]]));
    }

    #[test]
    fn a_family_needs_its_root_three_names_and_some_likeness() {
        let go = |name: &str, text: &str| family(name, text, "a").unwrap_err().to_string();
        assert!(go("root", ">b\nMKVL\n>c\nMKVL\n>d\nMKVL\n").contains("no protein called a"));
        assert!(go("two", ">a\nMKVL\n>b\nMKVL\n").contains("at least three"));
        assert!(go("twice", ">a\nMKVL\n>b\nMKVL\n>b\nMKVL\n").contains("share a name"));
        assert!(go("alien", ">a\nWWWW\n>b\nGGGG\n>c\nPPPP\n").contains("too different"));
        assert!(run(Path::new("/nonexistent/x.fa"), "a", &mut Vec::new()).is_err());
    }
}
