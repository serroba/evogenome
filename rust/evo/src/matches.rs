//! Which gene in genome B is "the same gene" as each gene in genome A: reciprocal best hits.
//!
//! Gene a in A and gene b in B are matched when b is a's best-scoring protein in B and a is b's
//! best-scoring protein in A (the usual working definition of orthologs between two genomes; see
//! Moreno-Hagelsieb and Latimer 2008, Bioinformatics 24:319). Scores are full Smith-Waterman
//! alignments (protein.rs). A match must also reach MIN_BITS and cover at least MIN_COVER of the
//! shorter protein, so that one shared domain in two otherwise different proteins does not count.
//!
//! Aligning every protein with every other would take days, so each protein is first compared with
//! the other genome through short words in a reduced alphabet (amino acids that often replace each
//! other share a letter, after Murphy et al. 2000). Each shared word is extended along its diagonal
//! without gaps, as BLAST does, and only the CANDIDATES proteins with the best extensions are aligned.
//! Measured against aligning everything (`--exhaustive`) on 200 E. coli proteins and all of yeast,
//! the most distant pair here, this finds 27 of the 30 matches (the 3 it misses score under 70 bits); on
//! 200 fruit fly proteins and all human ones it finds 115 of 117, about 100 times faster.
//!
//! Input: two FASTA files, one protein per gene (the first word of each header is its id).
//! Output: tab-separated, one line per match:
//!   a_id  b_id  bits  identical  positive  columns  a_from  a_to  a_len  b_from  b_to  b_len
//! with the aligned stretches 0-based and end-exclusive.

use crate::protein::{align, bits, encode, score, sw_score, X};
use std::collections::HashMap;
use std::fs;
use std::io::{self, Write};
use std::path::Path;
use std::sync::atomic::{AtomicUsize, Ordering};

pub const MIN_BITS: f64 = 50.0;
pub const MIN_COVER: f64 = 0.5;
const CANDIDATES: usize = 20;
const WORD: usize = 5;
/// Words found in more places than this in a genome are mostly low-complexity stretches; skip them.
const MAX_PLACES: usize = 3000;
/// Ungapped extension stops once its score falls this far below the best it reached.
const X_DROP: i32 = 15;

/// Murphy et al.'s 10-letter alphabet: LVIM, C, A, G, ST, P, FYW, EDNQ, KR, H (in BLOSUM62's order ARNDCQEGHILKMFPSTWYV).
const REDUCED: [u8; 20] = [2, 8, 7, 7, 1, 7, 7, 3, 9, 0, 0, 8, 0, 6, 5, 4, 4, 6, 6, 0];

pub struct Proteins {
    pub ids: Vec<String>,
    pub seqs: Vec<Vec<u8>>,
}

pub fn read_fasta(path: &Path) -> io::Result<Proteins> {
    let text = fs::read(path)?;
    let (mut ids, mut seqs, mut cur): (Vec<String>, Vec<Vec<u8>>, Vec<u8>) = (vec![], vec![], vec![]);
    for line in text.split(|&c| c == b'\n') {
        let line = line.strip_suffix(b"\r").unwrap_or(line);
        if let Some(head) = line.strip_prefix(b">") {
            if !ids.is_empty() {
                seqs.push(encode(&cur));
                cur.clear();
            }
            let id = head.split(|c| c.is_ascii_whitespace()).next().unwrap_or(b"");
            ids.push(String::from_utf8_lossy(id).into_owned());
        } else if !ids.is_empty() {
            cur.extend(line.iter().filter(|c| !c.is_ascii_whitespace()));
        }
    }
    if !ids.is_empty() {
        seqs.push(encode(&cur));
    }
    Ok(Proteins { ids, seqs })
}

/// Words of WORD reduced letters, as numbers below 10^WORD, with their positions. Words with an X are skipped.
fn words(seq: &[u8]) -> impl Iterator<Item = (usize, usize)> + '_ {
    seq.windows(WORD)
        .enumerate()
        .filter(|(_, w)| !w.contains(&X))
        .map(|(i, w)| (i, w.iter().fold(0usize, |k, &c| k * 10 + REDUCED[c as usize] as usize)))
}

/// Where each word occurs in a genome's proteins: (protein, position) pairs grouped by word.
struct Index {
    start: Vec<u32>,
    places: Vec<(u32, u32)>,
}

impl Index {
    fn new(p: &Proteins) -> Index {
        let keys = 10usize.pow(WORD as u32);
        let mut count = vec![0u32; keys + 1];
        for s in &p.seqs {
            for (_, k) in words(s) {
                count[k + 1] += 1;
            }
        }
        for k in 0..keys {
            count[k + 1] += count[k];
        }
        let mut fill = count.clone();
        let mut places = vec![(0u32, 0u32); count[keys] as usize];
        for (t, s) in p.seqs.iter().enumerate() {
            for (i, k) in words(s) {
                places[fill[k] as usize] = (t as u32, i as u32);
                fill[k] += 1;
            }
        }
        Index { start: count, places }
    }
    fn at(&self, k: usize) -> &[(u32, u32)] {
        &self.places[self.start[k] as usize..self.start[k + 1] as usize]
    }
}

/// Best ungapped score of a stretch through a[i..i+n] and b[j..j+n], extended both ways until the
/// score falls X_DROP below the best so far. Returns (score, end of the stretch in a).
fn extend(a: &[u8], b: &[u8], i: usize, j: usize, n: usize) -> (i32, usize) {
    let mut core = 0;
    for k in 0..n {
        core += score(a[i + k], b[j + k]);
    }
    let (mut run, mut right, mut end) = (0, 0, i + n);
    let (mut x, mut y) = (i + n, j + n);
    while x < a.len() && y < b.len() {
        run += score(a[x], b[y]);
        x += 1;
        y += 1;
        if run > right {
            right = run;
            end = x;
        } else if right - run > X_DROP {
            break;
        }
    }
    let (mut run, mut left) = (0, 0);
    let (mut x, mut y) = (i, j);
    while x > 0 && y > 0 {
        x -= 1;
        y -= 1;
        run += score(a[x], b[y]);
        if run > left {
            left = run;
        } else if left - run > X_DROP {
            break;
        }
    }
    (core + left + right, end)
}

/// The proteins of the indexed genome that look most like `q`, best first: each word hit is extended
/// along its diagonal without gaps (as BLAST does), and a protein is ranked by its best extension.
fn candidates(q: &[u8], to: &Proteins, index: &Index) -> Vec<u32> {
    let mut covered: HashMap<(u32, i64), usize> = HashMap::new(); // (protein, diagonal) -> end of the last extension in q
    let mut best: HashMap<u32, i32> = HashMap::new();
    for (i, k) in words(q) {
        let at = index.at(k);
        if at.len() > MAX_PLACES {
            continue;
        }
        for &(t, j) in at {
            let key = (t, i as i64 - j as i64);
            if covered.get(&key).is_some_and(|&end| i < end) {
                continue;
            }
            let (s, end) = extend(q, &to.seqs[t as usize], i, j as usize, WORD);
            covered.insert(key, end);
            let e = best.entry(t).or_insert(0);
            *e = (*e).max(s);
        }
    }
    let mut c: Vec<(u32, i32)> = best.into_iter().collect();
    c.sort_unstable_by(|a, b| b.1.cmp(&a.1).then(a.0.cmp(&b.0)));
    c.truncate(CANDIDATES);
    c.into_iter().map(|(t, _)| t).collect()
}

/// Runs `work(i)` for i in 0..n on every core and returns the results in order.
fn parallel<T: Send>(n: usize, work: impl Fn(usize) -> T + Sync) -> Vec<T> {
    let next = AtomicUsize::new(0);
    let threads = std::thread::available_parallelism().map_or(4, |n| n.get());
    let mut out: Vec<(usize, T)> = std::thread::scope(|s| {
        let handles: Vec<_> = (0..threads)
            .map(|_| {
                s.spawn(|| {
                    let mut got = Vec::new();
                    loop {
                        let i = next.fetch_add(1, Ordering::Relaxed);
                        if i >= n {
                            break got;
                        }
                        got.push((i, work(i)));
                    }
                })
            })
            .collect();
        handles.into_iter().flat_map(|h| h.join().unwrap()).collect()
    });
    out.sort_unstable_by_key(|(i, _)| *i);
    out.into_iter().map(|(_, t)| t).collect()
}

/// For each protein of `from`, its best-scoring protein in `to` as (index, raw score), if any scored.
fn best_hits(from: &Proteins, to: &Proteins, index: Option<&Index>) -> Vec<Option<(u32, i32)>> {
    parallel(from.seqs.len(), |i| {
        let q = &from.seqs[i];
        let mut best: Option<(u32, i32)> = None;
        let pick: Vec<u32> = match index {
            Some(index) => candidates(q, to, index),
            None => (0..to.seqs.len() as u32).collect(),
        };
        for t in pick {
            let s = sw_score(q, &to.seqs[t as usize]);
            // ties go to the lower index, so the answer does not depend on thread timing
            if best.is_none_or(|(bt, bs)| s > bs || (s == bs && t < bt)) {
                best = Some((t, s));
            }
        }
        best
    })
}

/// One reciprocal best hit, with the alignment's numbers.
#[derive(Debug, Clone, PartialEq)]
pub struct Match {
    pub a: usize,
    pub b: usize,
    pub bits: f64,
    pub identical: usize,
    pub positive: usize,
    pub columns: usize,
    pub a_range: (usize, usize),
    pub b_range: (usize, usize),
}

/// With `exhaustive`, every protein is aligned with every other instead of only the word-search candidates:
/// far slower, used to measure what the word search misses.
pub fn reciprocal_best_hits(a: &Proteins, b: &Proteins, exhaustive: bool) -> Vec<Match> {
    let (ia, ib) = if exhaustive { (None, None) } else { (Some(Index::new(a)), Some(Index::new(b))) };
    let ab = best_hits(a, b, ib.as_ref());
    let ba = best_hits(b, a, ia.as_ref());
    let pairs: Vec<(usize, usize)> = ab
        .iter()
        .enumerate()
        .filter_map(|(i, h)| h.and_then(|(j, _)| (ba[j as usize].map(|(k, _)| k as usize) == Some(i)).then_some((i, j as usize))))
        .collect();
    parallel(pairs.len(), |k| {
        let (i, j) = pairs[k];
        let al = align(&a.seqs[i], &b.seqs[j]);
        Match {
            a: i,
            b: j,
            bits: bits(al.score),
            identical: al.identical,
            positive: al.positive,
            columns: al.length,
            a_range: al.a_range,
            b_range: al.b_range,
        }
    })
    .into_iter()
    .filter(|m| {
        let shorter = a.seqs[m.a].len().min(b.seqs[m.b].len()) as f64;
        let covered = (m.a_range.1 - m.a_range.0).min(m.b_range.1 - m.b_range.0) as f64;
        m.bits >= MIN_BITS && covered >= MIN_COVER * shorter
    })
    .collect()
}

/// `evo match A.fa B.fa`: reciprocal best hits as tab-separated lines (see the top of this file).
pub fn run(a_path: &Path, b_path: &Path, exhaustive: bool, out: &mut impl Write) -> io::Result<()> {
    let (a, b) = (read_fasta(a_path)?, read_fasta(b_path)?);
    for m in reciprocal_best_hits(&a, &b, exhaustive) {
        writeln!(
            out,
            "{}\t{}\t{:.1}\t{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}\t{}",
            a.ids[m.a],
            b.ids[m.b],
            m.bits,
            m.identical,
            m.positive,
            m.columns,
            m.a_range.0,
            m.a_range.1,
            a.seqs[m.a].len(),
            m.b_range.0,
            m.b_range.1,
            b.seqs[m.b].len()
        )?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn rng(mut x: u32) -> impl FnMut() -> usize {
        move || {
            x = x.wrapping_mul(1103515245).wrapping_add(12345);
            (x >> 16) as usize
        }
    }
    fn random_protein(r: &mut impl FnMut() -> usize, n: usize) -> Vec<u8> {
        (0..n).map(|_| (r() % 20) as u8).collect()
    }
    /// A copy with about `change` of its letters replaced, and a few letters inserted or dropped.
    fn mutate(r: &mut impl FnMut() -> usize, p: &[u8], change: usize) -> Vec<u8> {
        let mut out = Vec::new();
        for &c in p {
            match r() % 100 {
                0 => {}
                1 => out.extend([c, (r() % 20) as u8]),
                k if k < 2 + change => out.push((r() % 20) as u8),
                _ => out.push(c),
            }
        }
        out
    }
    fn set(names: &[&str], seqs: Vec<Vec<u8>>) -> Proteins {
        Proteins { ids: names.iter().map(|s| s.to_string()).collect(), seqs }
    }

    #[test]
    fn finds_each_gene_and_not_the_unrelated_ones() {
        let mut r = rng(7);
        let ancestors: Vec<Vec<u8>> = (0..40)
            .map(|_| {
                let n = 150 + r() % 300;
                random_protein(&mut r, n)
            })
            .collect();
        // genome A: all 40, genome B: 30 of them diverged by ~30% plus 10 unrelated proteins, shuffled
        let a =
            set(&(0..40).map(|i| format!("a{i}")).collect::<Vec<_>>().iter().map(String::as_str).collect::<Vec<_>>(), ancestors.clone());
        let mut b_seqs = Vec::new();
        let mut b_names = Vec::new();
        for (i, p) in ancestors.iter().enumerate().take(30) {
            b_seqs.push(mutate(&mut r, p, 30));
            b_names.push(format!("b{i}"));
        }
        for i in 0..10 {
            b_seqs.push(random_protein(&mut r, 200));
            b_names.push(format!("junk{i}"));
        }
        let order: Vec<usize> = (0..40).rev().collect();
        let b =
            Proteins { ids: order.iter().map(|&i| b_names[i].clone()).collect(), seqs: order.iter().map(|&i| b_seqs[i].clone()).collect() };
        let found = reciprocal_best_hits(&a, &b, false);
        let mut pairs: Vec<(String, String)> = found.iter().map(|m| (a.ids[m.a].clone(), b.ids[m.b].clone())).collect();
        pairs.sort();
        let mut want: Vec<(String, String)> = (0..30).map(|i| (format!("a{i}"), format!("b{i}"))).collect();
        want.sort();
        assert_eq!(pairs, want);
        assert_eq!(reciprocal_best_hits(&a, &b, true), found, "the word search missed something");
        for m in &found {
            let pct = 100 * m.identical / m.columns;
            assert!((55..=85).contains(&pct), "{pct}% identical");
        }
    }

    #[test]
    fn of_two_copies_the_closer_one_is_the_match() {
        let mut r = rng(11);
        let p = random_protein(&mut r, 300);
        let a = set(&["a"], vec![p.clone()]);
        let b = set(&["far", "near"], vec![mutate(&mut r, &p, 40), mutate(&mut r, &p, 5)]);
        let found = reciprocal_best_hits(&a, &b, false);
        assert_eq!(found.len(), 1);
        assert_eq!(b.ids[found[0].b], "near");
    }

    #[test]
    fn a_shared_piece_of_a_longer_protein_is_not_enough() {
        let mut r = rng(5);
        let piece = random_protein(&mut r, 60);
        let a = set(&["a"], vec![[random_protein(&mut r, 300), piece.clone()].concat()]);
        let b = set(&["b"], vec![[piece, random_protein(&mut r, 300)].concat()]);
        assert!(reciprocal_best_hits(&a, &b, false).is_empty());
    }

    #[test]
    fn reads_fasta_and_writes_one_line_per_match() {
        let dir = std::env::temp_dir().join(format!("evo-match-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        let mut r = rng(3);
        let p = random_protein(&mut r, 200);
        let text = |name: &str, s: &[u8]| {
            format!(">{name} some description\n{}\n", s.iter().map(|&c| crate::protein::ALPHABET[c as usize] as char).collect::<String>())
        };
        fs::write(dir.join("a.fa"), text("gene1", &p) + &text("gene2", &random_protein(&mut r, 100))).unwrap();
        fs::write(dir.join("b.fa"), text("other1", &mutate(&mut r, &p, 10))).unwrap();
        let mut out = Vec::new();
        run(&dir.join("a.fa"), &dir.join("b.fa"), false, &mut out).unwrap();
        let out = String::from_utf8(out).unwrap();
        let f: Vec<&str> = out.trim_end().split('\t').collect();
        assert_eq!(out.lines().count(), 1);
        assert_eq!((f[0], f[1], f.len()), ("gene1", "other1", 12));
        assert_eq!(f[8], "200");
        fs::remove_dir_all(dir).unwrap();
    }
}
