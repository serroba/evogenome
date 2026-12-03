//! Protein alignment: Smith-Waterman local alignment with affine gaps (Gotoh 1982), BLOSUM62 scores,
//! gap open 11 and extend 1 (BLAST's defaults: a gap of length L costs 11 + L), and bit scores from
//! Karlin-Altschul statistics for that scoring system.
//!
//! web/src/align.ts is the same algorithm in the browser; tests/js/align.test.ts checks that both give
//! the same alignment of the same pair.

/// The 20 amino acids in BLOSUM62's order. Anything else (X, U, B, Z, ...) is encoded as X.
pub const ALPHABET: &[u8; 20] = b"ARNDCQEGHILKMFPSTWYV";
pub const X: u8 = 20;
pub const GAP_OPEN: i32 = 11;
pub const GAP_EXTEND: i32 = 1;
// Karlin-Altschul parameters for BLOSUM62 with gaps 11/1 (as used by NCBI BLAST).
const LAMBDA: f64 = 0.267;
const K: f64 = 0.041;

#[rustfmt::skip]
const BLOSUM62: [[i8; 20]; 20] = [
    //A   R   N   D   C   Q   E   G   H   I   L   K   M   F   P   S   T   W   Y   V
    [ 4, -1, -2, -2,  0, -1, -1,  0, -2, -1, -1, -1, -1, -2, -1,  1,  0, -3, -2,  0], // A
    [-1,  5,  0, -2, -3,  1,  0, -2,  0, -3, -2,  2, -1, -3, -2, -1, -1, -3, -2, -3], // R
    [-2,  0,  6,  1, -3,  0,  0,  0,  1, -3, -3,  0, -2, -3, -2,  1,  0, -4, -2, -3], // N
    [-2, -2,  1,  6, -3,  0,  2, -1, -1, -3, -4, -1, -3, -3, -1,  0, -1, -4, -3, -3], // D
    [ 0, -3, -3, -3,  9, -3, -4, -3, -3, -1, -1, -3, -1, -2, -3, -1, -1, -2, -2, -1], // C
    [-1,  1,  0,  0, -3,  5,  2, -2,  0, -3, -2,  1,  0, -3, -1,  0, -1, -2, -1, -2], // Q
    [-1,  0,  0,  2, -4,  2,  5, -2,  0, -3, -3,  1, -2, -3, -1,  0, -1, -3, -2, -2], // E
    [ 0, -2,  0, -1, -3, -2, -2,  6, -2, -4, -4, -2, -3, -3, -2,  0, -2, -2, -3, -3], // G
    [-2,  0,  1, -1, -3,  0,  0, -2,  8, -3, -3, -1, -2, -1, -2, -1, -2, -2,  2, -3], // H
    [-1, -3, -3, -3, -1, -3, -3, -4, -3,  4,  2, -3,  1,  0, -3, -2, -1, -3, -1,  3], // I
    [-1, -2, -3, -4, -1, -2, -3, -4, -3,  2,  4, -2,  2,  0, -3, -2, -1, -2, -1,  1], // L
    [-1,  2,  0, -1, -3,  1,  1, -2, -1, -3, -2,  5, -1, -3, -1,  0, -1, -3, -2, -2], // K
    [-1, -1, -2, -3, -1,  0, -2, -3, -2,  1,  2, -1,  5,  0, -2, -1, -1, -1, -1,  1], // M
    [-2, -3, -3, -3, -2, -3, -3, -3, -1,  0,  0, -3,  0,  6, -4, -2, -2,  1,  3, -1], // F
    [-1, -2, -2, -1, -3, -1, -1, -2, -2, -3, -3, -1, -2, -4,  7, -1, -1, -4, -3, -2], // P
    [ 1, -1,  1,  0, -1,  0,  0,  0, -1, -2, -2,  0, -1, -2, -1,  4,  1, -3, -2, -2], // S
    [ 0, -1,  0, -1, -1, -1, -1, -2, -2, -1, -1, -1, -1, -2, -1,  1,  5, -2, -2,  0], // T
    [-3, -3, -4, -4, -2, -2, -3, -2, -2, -3, -2, -3, -1,  1, -4, -3, -2, 11,  2, -3], // W
    [-2, -2, -2, -3, -2, -1, -2, -3,  2, -1, -1, -2, -1,  3, -3, -2, -2,  2,  7, -1], // Y
    [ 0, -3, -3, -3, -1, -2, -2, -3, -3,  3,  1, -2,  1, -1, -2, -2,  0, -3, -1,  4], // V
];

/// Score of two encoded residues. X against anything scores -1, as in NCBI's BLOSUM62.
#[inline]
pub fn score(a: u8, b: u8) -> i32 {
    if a == X || b == X {
        -1
    } else {
        BLOSUM62[a as usize][b as usize] as i32
    }
}

/// Upper-case letters to codes 0..=20. A final stop (`*`) is dropped; any other unknown letter becomes X.
pub fn encode(text: &[u8]) -> Vec<u8> {
    let mut map = [X; 256];
    for (i, &c) in ALPHABET.iter().enumerate() {
        map[c as usize] = i as u8;
        map[c.to_ascii_lowercase() as usize] = i as u8;
    }
    let text = text.strip_suffix(b"*").unwrap_or(text);
    text.iter().map(|&c| map[c as usize]).collect()
}

/// Bit score of a raw alignment score.
pub fn bits(raw: i32) -> f64 {
    (LAMBDA * raw as f64 - K.ln()) / std::f64::consts::LN_2
}

/// Best local alignment score of `a` against `b`, in O(len(a)) memory.
pub fn sw_score(a: &[u8], b: &[u8]) -> i32 {
    let (go, ge) = (GAP_OPEN + GAP_EXTEND, GAP_EXTEND);
    // profile[c][i]: score of residue c of b against a[i], so the inner loop reads one row
    let mut profile = vec![0i32; 21 * a.len()];
    for c in 0..21u8 {
        for (i, &x) in a.iter().enumerate() {
            profile[c as usize * a.len() + i] = score(x, c);
        }
    }
    let n = a.len();
    let mut h = vec![0i32; n + 1]; // H of the previous column, then this one
    let mut e = vec![0i32; n + 1]; // best score ending in a gap in a (residues of b left unpaired)
    let mut best = 0;
    for &c in b {
        let row = &profile[c as usize * n..(c as usize + 1) * n];
        let (mut diag, mut f) = (0i32, 0i32); // f: best score ending in a gap in b, down this column
        for i in 1..=n {
            e[i] = (e[i] - ge).max(h[i] - go);
            f = (f - ge).max(h[i - 1] - go);
            let v = (diag + row[i - 1]).max(e[i]).max(f).max(0);
            diag = h[i];
            h[i] = v;
            best = best.max(v);
        }
    }
    best
}

/// A local alignment with its traceback.
#[derive(Debug, Clone, PartialEq)]
pub struct Alignment {
    pub score: i32,
    /// Columns where both have a residue and they are the same.
    pub identical: usize,
    /// Columns where both have a residue that scores above zero (identical ones included).
    pub positive: usize,
    /// All columns, gaps included.
    pub length: usize,
    /// Aligned stretch of a and of b, 0-based, end exclusive.
    pub a_range: (usize, usize),
    pub b_range: (usize, usize),
    /// The two rows, with '-' for gaps (only filled in by `align_rows`).
    pub rows: Option<(String, String)>,
}

/// The best local alignment of a against b, with identity counts. Memory O(len(a) * len(b)) bytes.
pub fn align(a: &[u8], b: &[u8]) -> Alignment {
    align_inner(a, b, false)
}

/// As `align`, also returning the aligned rows as letters.
pub fn align_rows(a: &[u8], b: &[u8]) -> Alignment {
    align_inner(a, b, true)
}

fn align_inner(a: &[u8], b: &[u8], rows: bool) -> Alignment {
    let (go, ge) = (GAP_OPEN + GAP_EXTEND, GAP_EXTEND);
    let (n, m) = (a.len(), b.len());
    // Per cell, three things: where H came from (0 start, 1 diagonal, 2 from E, 3 from F), whether E
    // here extends E of the cell to the left, and whether F here extends F of the cell above.
    const FROM: u8 = 3;
    const E_EXT: u8 = 4;
    const F_EXT: u8 = 8;
    let w = m + 1;
    let mut tb = vec![0u8; (n + 1) * w];
    let mut h_prev = vec![0i32; w];
    let mut h_cur = vec![0i32; w];
    let mut f_col = vec![0i32; w]; // F, carried down each column j
    let (mut best, mut bi, mut bj) = (0, 0, 0);
    for i in 1..=n {
        let mut e = 0i32; // E along this row
        h_cur[0] = 0;
        for j in 1..=m {
            let mut t = 0u8;
            let e_open = h_cur[j - 1] - go;
            let e_ext = e - ge;
            e = if e_ext > e_open {
                t |= E_EXT;
                e_ext
            } else {
                e_open
            };
            let f_open = h_prev[j] - go;
            let f_ext = f_col[j] - ge;
            f_col[j] = if f_ext > f_open {
                t |= F_EXT;
                f_ext
            } else {
                f_open
            };
            let d = h_prev[j - 1] + score(a[i - 1], b[j - 1]);
            let (mut v, mut from) = (0, 0u8);
            if d > v {
                v = d;
                from = 1;
            }
            if e > v {
                v = e;
                from = 2;
            }
            if f_col[j] > v {
                v = f_col[j];
                from = 3;
            }
            h_cur[j] = v;
            tb[i * w + j] = t | from;
            if v > best {
                (best, bi, bj) = (v, i, j);
            }
        }
        std::mem::swap(&mut h_prev, &mut h_cur);
    }

    // Walk back from the best cell. `state` is which matrix we are in: 0 H, 2 E, 3 F.
    let (mut i, mut j, mut state) = (bi, bj, 0u8);
    let (mut identical, mut positive, mut length) = (0, 0, 0);
    let (mut ra, mut rb) = (Vec::new(), Vec::new());
    while i > 0 && j > 0 {
        let t = tb[i * w + j];
        if state == 0 {
            match t & FROM {
                0 => break,
                1 => {
                    let (x, y) = (a[i - 1], b[j - 1]);
                    if x == y && x != X {
                        identical += 1;
                    }
                    if score(x, y) > 0 {
                        positive += 1;
                    }
                    if rows {
                        ra.push(letter(x));
                        rb.push(letter(y));
                    }
                    length += 1;
                    i -= 1;
                    j -= 1;
                    continue;
                }
                s => {
                    state = s;
                    continue;
                }
            }
        }
        length += 1;
        if state == 2 {
            // E: a gap in a, b[j-1] unpaired
            if rows {
                ra.push(b'-');
                rb.push(letter(b[j - 1]));
            }
            if t & E_EXT == 0 {
                state = 0;
            }
            j -= 1;
        } else {
            // F: a gap in b, a[i-1] unpaired
            if rows {
                ra.push(letter(a[i - 1]));
                rb.push(b'-');
            }
            if t & F_EXT == 0 {
                state = 0;
            }
            i -= 1;
        }
    }
    ra.reverse();
    rb.reverse();
    Alignment {
        score: best,
        identical,
        positive,
        length,
        a_range: (i, bi),
        b_range: (j, bj),
        rows: rows.then(|| (String::from_utf8(ra).unwrap(), String::from_utf8(rb).unwrap())),
    }
}

fn letter(c: u8) -> u8 {
    if c == X {
        b'X'
    } else {
        ALPHABET[c as usize]
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blosum62_is_symmetric_with_the_known_diagonal() {
        for (i, row) in BLOSUM62.iter().enumerate() {
            for (j, &v) in row.iter().enumerate() {
                assert_eq!(v, BLOSUM62[j][i], "{} {}", ALPHABET[i] as char, ALPHABET[j] as char);
            }
        }
        let diag: Vec<i8> = (0..20).map(|i| BLOSUM62[i][i]).collect();
        assert_eq!(diag, [4, 5, 6, 6, 9, 5, 5, 6, 8, 4, 4, 5, 5, 6, 7, 4, 5, 11, 7, 4]);
        assert_eq!(score(encode(b"W")[0], encode(b"W")[0]), 11);
        assert_eq!(score(encode(b"L")[0], encode(b"I")[0]), 2);
        assert_eq!(score(X, encode(b"W")[0]), -1);
    }

    #[test]
    fn encoding_drops_a_final_stop_and_marks_unknown_letters() {
        assert_eq!(encode(b"MA*"), vec![12, 0]);
        assert_eq!(encode(b"MUA"), vec![12, X, 0]);
        assert_eq!(encode(b"ma"), vec![12, 0]);
    }

    #[test]
    fn identical_proteins_score_the_sum_of_the_diagonal() {
        let p = encode(b"MVHLTPEEKSAVTALWGKVNVDEVGGEALGRLLVVYPWTQRFFESFGDLSTPDAVMGNPKVKAHGKKVLGAFSDGLAHLDNLKGTFATLSELHCDKLHVDPENFRLLGNVLVCVLAHHFGKEFTPPVQAAYQKVVAGVANALAHKYH");
        let want: i32 = p.iter().map(|&c| score(c, c)).sum();
        assert_eq!(sw_score(&p, &p), want);
        let al = align(&p, &p);
        assert_eq!((al.score, al.identical, al.positive, al.length), (want, p.len(), p.len(), p.len()));
        assert_eq!((al.a_range, al.b_range), ((0, p.len()), (0, p.len())));
    }

    #[test]
    fn one_gap_costs_open_plus_length() {
        // WWWWWWWW against WWWWAAWWWW: either align 4 Ws and skip... the best is 8 W pairs with one gap of 2.
        let a = encode(b"WWWWWWWW");
        let b = encode(b"WWWWAAWWWW");
        let want = 8 * 11 - (GAP_OPEN + 2 * GAP_EXTEND);
        assert_eq!(sw_score(&a, &b), want);
        let al = align_rows(&a, &b);
        assert_eq!(al.score, want);
        assert_eq!(al.rows.unwrap(), ("WWWW--WWWW".to_string(), "WWWWAAWWWW".to_string()));
        assert_eq!((al.identical, al.length), (8, 10));
        // and the same the other way round, where the gap is in b
        let al = align_rows(&b, &a);
        assert_eq!(al.score, want);
        assert_eq!(al.rows.unwrap(), ("WWWWAAWWWW".to_string(), "WWWW--WWWW".to_string()));
    }

    #[test]
    fn local_alignment_ignores_unrelated_ends() {
        let core = b"CWHMYCWHMYCWHMY";
        let a = encode(&[b"AAAAAAAA".as_slice(), core, b"SSSSSS"].concat());
        let b = encode(&[b"GGGG".as_slice(), core, b"PPPPPPPPPPPP"].concat());
        let al = align(&a, &b);
        assert_eq!(al.score, sw_score(&a, &b));
        assert_eq!((al.a_range, al.b_range), ((8, 23), (4, 19)));
        assert_eq!(al.identical, 15);
    }

    #[test]
    fn score_only_and_traceback_agree_on_mutated_copies() {
        // a pseudo-random protein and copies with substitutions, insertions and deletions
        let mut x = 12345u32;
        let mut r = || {
            x = x.wrapping_mul(1103515245).wrapping_add(12345);
            (x >> 16) as usize
        };
        for _ in 0..30 {
            let a: Vec<u8> = (0..(50 + r() % 200)).map(|_| (r() % 20) as u8).collect();
            let mut b = Vec::new();
            for &c in &a {
                match r() % 20 {
                    0 => {}
                    1 => b.extend([c, (r() % 20) as u8]),
                    2 | 3 => b.push((r() % 20) as u8),
                    _ => b.push(c),
                }
            }
            let al = align_rows(&a, &b);
            assert_eq!(al.score, sw_score(&a, &b));
            assert_eq!(al.score, sw_score(&b, &a));
            let (ra, rb) = al.rows.unwrap();
            assert_eq!(ra.len(), al.length);
            assert_eq!(ra.replace('-', "").len(), al.a_range.1 - al.a_range.0);
            assert_eq!(rb.replace('-', "").len(), al.b_range.1 - al.b_range.0);
            // rescoring the rows gives the score
            let (mut s, mut gap_a, mut gap_b) = (0, false, false);
            for (p, q) in ra.bytes().zip(rb.bytes()) {
                if p == b'-' {
                    s -= if gap_a { GAP_EXTEND } else { GAP_OPEN + GAP_EXTEND };
                    (gap_a, gap_b) = (true, false);
                } else if q == b'-' {
                    s -= if gap_b { GAP_EXTEND } else { GAP_OPEN + GAP_EXTEND };
                    (gap_a, gap_b) = (false, true);
                } else {
                    s += score(encode(&[p])[0], encode(&[q])[0]);
                    (gap_a, gap_b) = (false, false);
                }
            }
            assert_eq!(s, al.score);
        }
    }

    #[test]
    fn bit_scores() {
        assert!((bits(0) - 4.608).abs() < 0.01);
        assert!((bits(200) - 81.65).abs() < 0.1);
    }
}
