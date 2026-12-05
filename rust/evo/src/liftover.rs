//! Moving positions from one assembly of a genome to another with a UCSC chain file (here hg19 to GRCh38).
//!
//! A chain file lists, for stretches of the old assembly (the "target", t), where the same letters lie in the new
//! one (the "query", q): a header line
//!   chain SCORE tName tSize tStrand tStart tEnd qName qSize qStrand qStart qEnd ID
//! then lines `size dt dq` (a block of `size` letters that line up, then gaps of dt and dq letters before the next
//! block) and a last line with only a size. Positions are 0-based. When qStrand is '-', the query positions count
//! from the end of the query chromosome, on its other strand: query position x is forward position qSize - 1 - x,
//! and its letters read as their complements.
//!
//! Chains can overlap on the old assembly. A block is kept only if no block of a higher-scoring chain already
//! covers any of its letters, so every old position moves to at most one new one.
//! The format: https://genome.ucsc.edu/goldenPath/help/chain.html

use std::collections::{BTreeMap, HashMap};
use std::io;

/// One stretch of the old assembly and where it lies in the new one.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Block {
    pub t_chrom: String,
    /// first old position (0-based)
    pub t: u64,
    pub len: u64,
    pub q_chrom: String,
    /// first new position, counted on the chain's query strand
    q: u64,
    pub minus: bool,
    q_size: u64,
}

impl Block {
    /// The new forward-strand position (0-based) of old position `t` (0-based), which must lie in the block.
    pub fn to_q(&self, t: u64) -> u64 {
        let x = self.q + (t - self.t);
        if self.minus {
            self.q_size - 1 - x
        } else {
            x
        }
    }
}

/// The kept blocks of a chain file.
#[derive(Debug, Default)]
pub struct Lift {
    /// (old chromosome, new chromosome) -> blocks in order of old position
    pairs: HashMap<(String, String), Vec<Block>>,
}

fn bad(line: usize, what: &str) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, format!("chain file, line {line}: {what}"))
}

fn num(s: Option<&str>, line: usize) -> io::Result<u64> {
    s.and_then(|x| x.parse().ok()).ok_or_else(|| bad(line, "a number is missing or not a whole number"))
}

impl Lift {
    /// Reads chain text. `name` turns a chromosome name of the file into ours, or None to leave its chains out
    /// (for example "chr1" -> "1", and alternative haplotypes -> None).
    pub fn parse(text: &str, name: impl Fn(&str) -> Option<String>) -> io::Result<Lift> {
        /// A chain being read: its score, what each of its blocks shares (None for a chain left out), where its
        /// next block starts (old and new), and its blocks so far.
        struct Open {
            score: f64,
            proto: Option<Block>,
            t: u64,
            q: u64,
            blocks: Vec<Block>,
        }
        let mut chains: Vec<(f64, Vec<Block>)> = Vec::new();
        let mut open: Option<Open> = None;
        for (i, raw) in text.lines().enumerate() {
            let line = i + 1;
            let f: Vec<&str> = raw.split_whitespace().collect();
            if f.is_empty() {
                continue;
            }
            if f[0] == "chain" {
                if let Some(c) = open.take() {
                    chains.push((c.score, c.blocks));
                }
                if f.len() < 12 {
                    return Err(bad(line, "a chain header needs 12 fields"));
                }
                let score: f64 = f[1].parse().map_err(|_| bad(line, "the score is not a number"))?;
                if f[4] != "+" {
                    return Err(bad(line, "the old assembly must be on the + strand"));
                }
                let minus = match f[9] {
                    "+" => false,
                    "-" => true,
                    _ => return Err(bad(line, "the strand must be + or -")),
                };
                let (t, q_size, q) = (num(f.get(5).copied(), line)?, num(f.get(8).copied(), line)?, num(f.get(10).copied(), line)?);
                let proto = match (name(f[2]), name(f[7])) {
                    (Some(t_chrom), Some(q_chrom)) => Some(Block { t_chrom, t: 0, len: 0, q_chrom, q: 0, minus, q_size }),
                    _ => None,
                };
                open = Some(Open { score, proto, t, q, blocks: Vec::new() });
                continue;
            }
            let Some(c) = open.as_mut() else { return Err(bad(line, "a block before any chain header")) };
            let size = num(f.first().copied(), line)?;
            if let Some(p) = &c.proto {
                if c.q + size > p.q_size {
                    return Err(bad(line, "a block runs past the end of the new chromosome"));
                }
                if size > 0 {
                    c.blocks.push(Block { t: c.t, len: size, q: c.q, ..p.clone() });
                }
            }
            match f.len() {
                1 => {}
                3 => {
                    c.t += size + num(f.get(1).copied(), line)?;
                    c.q += size + num(f.get(2).copied(), line)?;
                }
                _ => return Err(bad(line, "a block line has one or three numbers")),
            }
        }
        if let Some(c) = open.take() {
            chains.push((c.score, c.blocks));
        }
        // the best chains first; a block is dropped if a better one already covers any of its old letters
        chains.sort_by(|a, b| b.0.total_cmp(&a.0));
        let mut taken: HashMap<String, BTreeMap<u64, u64>> = HashMap::new();
        let mut lift = Lift::default();
        for (_, blocks) in chains {
            for b in blocks {
                let spans = taken.entry(b.t_chrom.clone()).or_default();
                let (s, e) = (b.t, b.t + b.len);
                if spans.range(..e).next_back().is_some_and(|(_, &end)| end > s) {
                    continue;
                }
                spans.insert(s, e);
                lift.pairs.entry((b.t_chrom.clone(), b.q_chrom.clone())).or_default().push(b);
            }
        }
        for v in lift.pairs.values_mut() {
            v.sort_by_key(|b| b.t);
        }
        Ok(lift)
    }

    /// The blocks from old chromosome `t` to new chromosome `q`, in order of old position.
    pub fn between(&self, t: &str, q: &str) -> &[Block] {
        self.pairs.get(&(t.to_string(), q.to_string())).map_or(&[], Vec::as_slice)
    }

    /// The old chromosomes with blocks into new chromosome `q`, sorted.
    pub fn sources(&self, q: &str) -> Vec<String> {
        let mut v: Vec<String> = self.pairs.keys().filter(|(_, qc)| qc == q).map(|(t, _)| t.clone()).collect();
        v.sort();
        v
    }

    /// The new position (chromosome, 0-based) of old position `t` (0-based) on old chromosome `chrom`, if any.
    #[cfg(test)]
    pub fn position(&self, chrom: &str, t: u64) -> Option<(String, u64)> {
        self.pairs.iter().filter(|((tc, _), _)| tc == chrom).find_map(|((_, qc), blocks)| {
            let k = blocks.partition_point(|b| b.t + b.len <= t);
            blocks.get(k).filter(|b| b.t <= t).map(|b| (qc.clone(), b.to_q(t)))
        })
    }
}

/// "chr1" -> "1", ..., "chrX" -> "X": the chromosomes whose letters are read, and no others.
pub fn primary(name: &str) -> Option<String> {
    let n = name.strip_prefix("chr").unwrap_or(name);
    let numbered = n.parse::<u32>().is_ok_and(|k| (1..=22).contains(&k)) && !n.starts_with('0');
    (numbered || n == "X").then(|| n.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    // Old chr1 0..30 lies at new chr1 100..130 except for a 5-letter gap; old chr1 40..50 lies on the other strand
    // of new chr2 (length 1000) at 10..20 counted from its end; a weaker chain claims old chr1 45..55 and loses.
    const CHAIN: &str = "chain 1000 chr1 500 + 0 30 chr1 900 + 100 135 1
10 5 10
15

chain 50 chr1 500 + 45 55 chr1 900 + 300 310 3
10

chain 500 chr1 500 + 40 50 chr2 1000 - 10 20 2
10

chain 10 chr1_gl000191_random 500 + 0 10 chr1 900 + 0 10 4
10
";

    #[test]
    fn blocks_gaps_strands_and_overlaps() {
        let l = Lift::parse(CHAIN, primary).unwrap();
        let b = l.between("1", "1");
        assert_eq!(b.iter().map(|b| (b.t, b.len)).collect::<Vec<_>>(), vec![(0, 10), (15, 15)], "the weaker chain's block is dropped");
        assert_eq!(b[0].to_q(3), 103);
        assert_eq!(b[1].to_q(15), 120, "after a gap of 5 old and 10 new letters");
        let m = &l.between("1", "2")[0];
        assert!(m.minus);
        assert_eq!(m.to_q(40), 1000 - 1 - 10);
        assert_eq!(m.to_q(49), 1000 - 1 - 19);
        assert_eq!(l.position("1", 3), Some(("1".into(), 103)));
        assert_eq!(l.position("1", 12), None, "in the gap");
        assert_eq!(l.position("1", 42), Some(("2".into(), 987)));
        assert_eq!(l.position("9", 0), None);
        assert_eq!(l.sources("1"), vec!["1".to_string()]);
        assert_eq!(l.sources("2"), vec!["1".to_string()]);
        assert!(l.between("2", "1").is_empty());
    }

    #[test]
    fn names_and_bad_files() {
        assert_eq!(primary("chr7").as_deref(), Some("7"));
        assert_eq!(primary("X").as_deref(), Some("X"));
        assert_eq!(primary("chrY"), None);
        assert_eq!(primary("chr23"), None);
        assert_eq!(primary("chr6_ssto_hap7"), None);
        assert_eq!(primary("chr01"), None);
        for (text, why) in [
            ("10\n", "a block before any chain header"),
            ("chain 1 chr1 9 + 0 1 chr1 9 +\n", "12 fields"),
            ("chain x chr1 9 + 0 1 chr1 9 + 0 1 1\n", "not a number"),
            ("chain 1 chr1 9 - 0 1 chr1 9 + 0 1 1\n", "+ strand"),
            ("chain 1 chr1 9 + 0 1 chr1 9 * 0 1 1\n", "+ or -"),
            ("chain 1 chr1 9 + 0 1 chr1 9 + 0 1 1\nz\n", "whole number"),
            ("chain 1 chr1 9 + 0 1 chr1 9 + 0 1 1\n1 2\n", "one or three"),
            ("chain 1 chr1 99 + 0 20 chr1 9 + 0 20 1\n20\n", "past the end"),
        ] {
            let e = Lift::parse(text, primary).unwrap_err().to_string();
            assert!(e.contains(why), "{text:?}: {e}");
        }
    }
}
