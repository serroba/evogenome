//! Reading DNA the way a cell does: the other strand, and the genetic code (NCBI's translation tables).
//! The same as web/src/genetics.ts (tests/js/genetics.test.ts compares them through `evo genetic-code`).

const BASES: &[u8; 4] = b"TCAG";
/// The standard code: codons in the order TTT, TTC, TTA, TTG, TCT, ... (BASES, first letter slowest).
const STANDARD: &[u8; 64] = b"FFLLSSSSYY**CC*WLLLLPPPPHHQQRRRRIIIMTTTTNNKKSSRRVVVVAAAADDEEGGGG";

/// How a translation table differs from the standard code (tables not listed read like the standard one).
fn differences(table: u32) -> &'static [(&'static [u8; 3], u8)] {
    match table {
        2 => &[(b"AGA", b'*'), (b"AGG", b'*'), (b"ATA", b'M'), (b"TGA", b'W')],
        3 => &[(b"ATA", b'M'), (b"CTT", b'T'), (b"CTC", b'T'), (b"CTA", b'T'), (b"CTG", b'T'), (b"TGA", b'W')],
        4 => &[(b"TGA", b'W')],
        5 => &[(b"AGA", b'S'), (b"AGG", b'S'), (b"ATA", b'M'), (b"TGA", b'W')],
        _ => &[],
    }
}

fn base(b: u8) -> Option<usize> {
    BASES.iter().position(|&x| x == b)
}

/// One amino acid per whole codon; 'X' for a codon with a letter other than A, C, G or T.
pub fn translate(cds: &[u8], table: u32) -> String {
    let diff = differences(table);
    cds.as_chunks::<3>()
        .0
        .iter()
        .map(|c| {
            if let Some(&(_, a)) = diff.iter().find(|(codon, _)| codon[..] == *c) {
                return a as char;
            }
            match (base(c[0]), base(c[1]), base(c[2])) {
                (Some(x), Some(y), Some(z)) => STANDARD[16 * x + 4 * y + z] as char,
                _ => 'X',
            }
        })
        .collect()
}

/// Every codon's amino acid in a translation table, codons in TCAG order: what the browser's tables must equal.
pub fn table(number: u32) -> Vec<(String, char)> {
    let mut out = Vec::with_capacity(64);
    for &a in BASES {
        for &b in BASES {
            for &c in BASES {
                let codon = [a, b, c];
                out.push((String::from_utf8_lossy(&codon).into_owned(), translate(&codon, number).chars().next().unwrap_or('X')));
            }
        }
    }
    out
}

/// The other strand, read in its own direction: A<->T, C<->G, N stays; any other letter stays as it is.
pub fn revcomp(dna: &[u8]) -> Vec<u8> {
    dna.iter()
        .rev()
        .map(|&b| match b {
            b'A' => b'T',
            b'T' => b'A',
            b'C' => b'G',
            b'G' => b'C',
            x => x,
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_codons_with_the_right_table() {
        assert_eq!(translate(b"ATGGCTTGGTAA", 1), "MAW*");
        assert_eq!(translate(b"ATGGCTTGGTA", 1), "MAW", "a partial codon at the end is not read");
        assert_eq!(translate(b"TGAATAAGA", 1), "*IR");
        assert_eq!(translate(b"TGAATAAGA", 2), "WM*", "vertebrate mitochondria");
        assert_eq!(translate(b"TGACTT", 3), "WT");
        assert_eq!(translate(b"TGA", 4), "W");
        assert_eq!(translate(b"AGAATA", 5), "SM");
        assert_eq!(translate(b"TGA", 11), "*", "bacteria read like the standard code");
        assert_eq!(translate(b"ANGRTT", 1), "XX");
        assert_eq!(translate(b"", 1), "");
    }

    #[test]
    fn whole_tables() {
        let t2 = table(2);
        assert_eq!(t2.len(), 64);
        assert_eq!(t2[0], ("TTT".to_string(), 'F'));
        assert_eq!(t2.iter().find(|(c, _)| c == "TGA").unwrap().1, 'W');
        assert_eq!(table(1).iter().filter(|(_, a)| *a == '*').count(), 3);
    }

    #[test]
    fn the_other_strand() {
        assert_eq!(revcomp(b"ACGTNRa"), b"aRNACGT");
    }
}
