//! Three kinds of human, letter by letter, with the chimpanzee as the outgroup.
//!
//! `chimp`: splits a UCSC net alignment of hg19 to the chimpanzee (.axt text on standard input) into one file per
//!          human chromosome, OUTDIR/<chrom>.bin: one byte per hg19 position (byte i is position i + 1) holding the
//!          chimpanzee letter aligned there, in upper case, or 0 where nothing is aligned.
//!
//! `three`: walks one chromosome of the Altai Neandertal and the Denisovan genotype files (one row for every
//!          called letter), the 1000 Genomes genotypes of 2,504 living people (rows only where someone differs from
//!          the reference) and the chimpanzee letters, all on hg19. A letter is compared when both archaic genomes
//!          have a confident call there (genotype quality 30 or more, single letters, the same reference letter).
//!          It is then skipped unless the 1000 Genomes strict mask marks living people's calls there as reliable,
//!          the chimpanzee has an aligned letter, and no more than two different letters occur among them all.
//!          The chimpanzee's letter is taken as the older one; the other letter is the newer ("derived") one, and
//!          the pattern says who carries it:
//!            Neandertal: on 0, 1 or 2 of her two copies;   Denisovan: the same;
//!            living people: none (0), some (1) or all (2) of the copies in 1000 Genomes.
//!
//! Output, one line per window: chrom, window, letters compared, letters skipped, the 27 pattern counts
//! (pattern = 9 * Neandertal copies + 3 * Denisovan copies + living people), then nine sums, over the compared
//! letters, of the chance that one random copy of each of two genomes differs:
//!   living-Neandertal, living-Denisovan, Neandertal-Denisovan, living-chimpanzee, Neandertal-chimpanzee,
//!   Denisovan-chimpanzee, two living people, and the Neandertal's and the Denisovan's own two copies.
//! With --sites, every compared letter whose pattern is neither "nobody has a newer letter" nor "everyone has it"
//! is also written there: pos, reference, chimpanzee, newer letter, Neandertal copies, Denisovan copies, living
//! people (0, 1, 2), and the share of living people's copies that carry it.

use std::collections::HashSet;
use std::fs;
use std::io::{self, BufReader, Read, Write};
use std::path::Path;

use crate::calls::{self, References};
use crate::vcf::{self, Input, Row, MIN_GQ};

pub const PATTERNS: usize = 27;
pub const SUMS: usize = 9;
/// Positions at or beyond this are ignored (no human chromosome is this long).
const MAX_POS: u64 = 260_000_000;

fn invalid(msg: impl Into<String>) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, msg.into())
}

// ---------- the chimpanzee letters ----------

fn write_bin(dir: &Path, chrom: &str, letters: &[u8]) -> io::Result<()> {
    let part = dir.join(format!("{chrom}.bin.part"));
    fs::write(&part, letters)?;
    fs::rename(&part, dir.join(format!("{chrom}.bin")))
}

pub fn chimp(input: impl Read, outdir: &Path) -> io::Result<()> {
    fs::create_dir_all(outdir)?;
    let mut r = BufReader::with_capacity(1 << 20, input);
    let (mut head, mut human, mut other) = (Vec::new(), Vec::new(), Vec::new());
    let (mut name, mut letters, mut seen) = (None::<String>, Vec::<u8>::new(), HashSet::new());
    while vcf::next_line(&mut r, &mut head)? {
        if head.is_empty() || head[0] == b'#' {
            continue;
        }
        if !vcf::next_line(&mut r, &mut human)? || !vcf::next_line(&mut r, &mut other)? {
            return Err(invalid("an alignment block ends early"));
        }
        let f: Vec<&[u8]> = head.split(|&c| c == b' ').collect();
        if f.len() < 9 {
            return Err(invalid("an alignment block has a short header"));
        }
        let chrom = String::from_utf8_lossy(f[1].strip_prefix(b"chr").unwrap_or(f[1])).into_owned();
        if chrom.contains('_') {
            continue; // alternative and unplaced pieces
        }
        if name.as_deref() != Some(chrom.as_str()) {
            if let Some(done) = name.take() {
                write_bin(outdir, &done, &letters)?;
            }
            if !seen.insert(chrom.clone()) {
                return Err(invalid(format!("chromosome {chrom} appears twice: the alignment must be grouped by chromosome")));
            }
            name = Some(chrom);
            letters.clear();
        }
        let mut pos = vcf::leading_u64(f[2]);
        if pos == 0 || pos >= MAX_POS || human.len() != other.len() {
            return Err(invalid("an alignment block has a bad start or rows of different lengths"));
        }
        for (&h, &c) in human.iter().zip(other.iter()) {
            if h == b'-' {
                continue;
            }
            if c != b'-' {
                let i = (pos - 1) as usize;
                if letters.len() <= i {
                    letters.resize(i + 1, 0);
                }
                letters[i] = c.to_ascii_uppercase();
            }
            pos += 1;
        }
    }
    if let Some(done) = name {
        write_bin(outdir, &done, &letters)?;
    }
    Ok(())
}

// ---------- living people ----------

/// What 1000 Genomes says about one position.
#[derive(Clone, Copy, Debug, PartialEq)]
pub(crate) enum Living {
    /// No row: everyone carries the reference letter.
    Absent,
    /// One single-letter difference: `ac` of the `an` copies carry `alt`.
    Snp { reference: u8, alt: u8, ac: u64, an: u64 },
    /// More than one letter differs here; the position is skipped.
    Unclear,
}

#[derive(Clone, Copy)]
struct PeopleRow {
    pos: u64,
    living: Living,
    snp: bool,
}

fn info_number(info: &[u8], key: &[u8]) -> Option<u64> {
    info.split(|&c| c == b';')
        .find_map(|kv| kv.strip_prefix(key).and_then(|v| v.strip_prefix(b"=")))
        .filter(|v| !v.is_empty() && v.iter().all(u8::is_ascii_digit))
        .map(vcf::leading_u64)
}

/// Reads one 1000 Genomes row. Rows that change more than one letter are ignored, unless they offer several
/// alternatives (then the position is unclear).
fn parse_people(line: &[u8]) -> Option<PeopleRow> {
    if line.first() == Some(&b'#') {
        return None;
    }
    let f: Vec<&[u8]> = line.splitn(9, |&c| c == b'\t').take(8).collect();
    if f.len() < 8 {
        return None;
    }
    let pos = vcf::leading_u64(f[1]);
    let (reference, alt, info) = (f[3], f[4], f[7]);
    if alt.contains(&b',') {
        return Some(PeopleRow { pos, living: Living::Unclear, snp: true });
    }
    if reference.len() != 1 || alt.len() != 1 {
        return Some(PeopleRow { pos, living: Living::Absent, snp: false });
    }
    let living = match (info_number(info, b"AC"), info_number(info, b"AN")) {
        (Some(ac), Some(an)) if an > 0 && ac <= an => Living::Snp { reference: reference[0], alt: alt[0], ac, an },
        _ => Living::Unclear,
    };
    Some(PeopleRow { pos, living, snp: true })
}

pub(crate) struct People {
    input: Input<'static>,
    line: Vec<u8>,
    next: Option<PeopleRow>,
}

impl People {
    pub(crate) fn open(path: &str) -> io::Result<People> {
        let mut p = People { input: Input::open(path)?, line: Vec::with_capacity(1 << 16), next: None };
        p.advance()?;
        Ok(p)
    }

    fn advance(&mut self) -> io::Result<()> {
        self.next = None;
        while self.input.line(&mut self.line)? {
            if let Some(r) = parse_people(&self.line) {
                self.next = Some(r);
                break;
            }
        }
        Ok(())
    }

    /// What living people carry at `p`. Calls must come in increasing order of position.
    fn at(&mut self, p: u64) -> io::Result<Living> {
        while let Some(r) = self.next {
            if r.pos >= p {
                break;
            }
            self.advance()?;
        }
        self.gather(p)
    }

    /// The next position with a row, and what living people carry there.
    pub(crate) fn next_position(&mut self) -> io::Result<Option<(u64, Living)>> {
        match self.next {
            Some(r) => Ok(Some((r.pos, self.gather(r.pos)?))),
            None => Ok(None),
        }
    }

    pub(crate) fn finish(self) -> io::Result<()> {
        self.input.finish()
    }

    /// Reads every row at `p`, where the next row is at `p` or after it.
    fn gather(&mut self, p: u64) -> io::Result<Living> {
        let mut found = Living::Absent;
        while let Some(r) = self.next {
            if r.pos != p {
                break;
            }
            if r.snp {
                found = if found == Living::Absent { r.living } else { Living::Unclear };
            }
            self.advance()?;
        }
        Ok(found)
    }
}

// ---------- the mask of reliable positions ----------

pub(crate) struct Mask {
    spans: Vec<(u64, u64)>,
    i: usize,
}

impl Mask {
    /// The spans (0-based, end excluded) of one chromosome, from a BED file naming it "chr1" or "1".
    pub(crate) fn load(path: &str, chrom: &[u8]) -> io::Result<Mask> {
        let mut input = Input::open(path)?;
        let (mut line, mut spans) = (Vec::new(), Vec::new());
        while input.line(&mut line)? {
            let mut f = line.split(|&c| c == b'\t');
            let name = f.next().unwrap_or_default();
            if name.strip_prefix(b"chr").unwrap_or(name) != chrom {
                continue;
            }
            let (s, e) = (f.next().map(vcf::leading_u64), f.next().map(vcf::leading_u64));
            if let (Some(s), Some(e)) = (s, e) {
                spans.push((s, e));
            }
        }
        input.finish()?;
        spans.sort_unstable();
        Ok(Mask { spans, i: 0 })
    }

    pub(crate) fn spans(&self) -> &[(u64, u64)] {
        &self.spans
    }

    /// Whether 1-based position `p` is inside. Calls must come in increasing order of position.
    fn has(&mut self, p: u64) -> bool {
        let z = p - 1;
        while self.spans.get(self.i).is_some_and(|&(_, e)| e <= z) {
            self.i += 1;
        }
        self.spans.get(self.i).is_some_and(|&(s, _)| s <= z)
    }
}

// ---------- one letter ----------

/// Who carries the newer letter at one compared position.
#[derive(Debug, PartialEq)]
pub(crate) struct Site {
    pub derived: u8,
    pub n: u8,
    pub d: u8,
    pub s: u8,
    pub share: f64,
}

impl Site {
    pub fn pattern(&self) -> usize {
        9 * self.n as usize + 3 * self.d as usize + self.s as usize
    }
}

fn is_letter(c: u8) -> bool {
    matches!(c, b'A' | b'C' | b'G' | b'T')
}

/// Classifies one position where both archaic genomes have a confident single-letter call with the same
/// reference letter. None means the position is skipped.
pub(crate) fn classify(a: &Row, b: &Row, living: Living, chimp: u8, reliable: bool) -> Option<Site> {
    if !reliable || !is_letter(chimp) {
        return None;
    }
    let r = a.reference;
    let nean = [vcf::allele(a.g1, a), vcf::allele(a.g2, a)];
    let deni = [vcf::allele(b.g1, b), vcf::allele(b.g2, b)];
    let (people_alt, ac, an) = match living {
        Living::Unclear => return None,
        Living::Absent => (None, 0, 0),
        Living::Snp { reference, alt, ac, an } => {
            if reference != r {
                return None;
            }
            (if ac > 0 { Some(alt) } else { None }, ac, an)
        }
    };
    let mut letters = vec![r, chimp, nean[0], nean[1], deni[0], deni[1]];
    letters.extend(people_alt);
    if !letters.iter().all(|&c| is_letter(c)) {
        return None;
    }
    let derived = letters.iter().copied().find(|&c| c != chimp);
    if letters.iter().any(|&c| c != chimp && Some(c) != derived) {
        return None; // three different letters
    }
    let Some(derived) = derived else {
        return Some(Site { derived: chimp, n: 0, d: 0, s: 0, share: 0.0 });
    };
    let copies = |xs: [u8; 2]| xs.iter().filter(|&&c| c == derived).count() as u8;
    let share = if an == 0 {
        f64::from(u8::from(r == derived))
    } else if r == derived {
        (an - ac) as f64 / an as f64
    } else {
        ac as f64 / an as f64 // the newer letter is the 1000 Genomes alternative
    };
    let s = if share <= 0.0 {
        0
    } else if share >= 1.0 {
        2
    } else {
        1
    };
    Some(Site { derived, n: copies(nean), d: copies(deni), s, share })
}

/// The chance that one random copy of each of two genomes differs, for the nine pairs in the output.
pub(crate) fn sums(site: &Site) -> [f64; SUMS] {
    let (n, d, s) = (f64::from(site.n) / 2.0, f64::from(site.d) / 2.0, site.share);
    let apart = |x: f64, y: f64| x * (1.0 - y) + (1.0 - x) * y;
    [
        apart(s, n),
        apart(s, d),
        apart(n, d),
        s,
        n,
        d,
        2.0 * s * (1.0 - s),
        f64::from(u8::from(site.n == 1)),
        f64::from(u8::from(site.d == 1)),
    ]
}

// ---------- one chromosome ----------

pub struct Files<'a> {
    /// A VCF, or a compact copy (calls.rs) when `reference` names the folder of reference letters.
    pub altai: &'a str,
    pub denisova: &'a str,
    pub people: &'a str,
    pub mask: &'a str,
    pub chimp: &'a str,
    pub reference: Option<&'a str>,
}

pub fn run(files: &Files, size: u64, sites: Option<&Path>, out: &mut impl Write) -> io::Result<()> {
    let chimp = fs::read(files.chimp)?;
    let mut refs = files.reference.map(|d| References::new(Path::new(d)));
    let mut a = calls::open(files.altai, refs.as_mut())?;
    let mut b = calls::open(files.denisova, refs.as_mut())?;
    let mut people = People::open(files.people)?;
    let mut sites = match sites {
        Some(p) => Some(io::BufWriter::new(fs::File::create(p)?)),
        None => None,
    };
    let mut counts: Vec<[u64; PATTERNS + 2]> = Vec::new();
    let mut totals: Vec<[f64; SUMS]> = Vec::new();
    let (mut chrom, mut mask, mut last) = (Vec::new(), None::<Mask>, 0u64);

    // the Denisovan is kept one row ahead; None once it has ended
    let mut next_b = b.next_row()?;
    while let Some(ra) = a.next_row()? {
        if ra.pos <= last || ra.pos >= MAX_POS {
            continue; // a second row for one position, or past every chromosome
        }
        last = ra.pos;
        if mask.is_none() {
            chrom = a.chrom().to_vec();
            mask = Some(Mask::load(files.mask, &chrom)?);
        }
        while next_b.is_some_and(|r| r.pos < ra.pos) {
            next_b = b.next_row()?;
        }
        let Some(rb) = next_b else { break };
        if rb.pos != ra.pos {
            continue;
        }
        if ra.gq < MIN_GQ || rb.gq < MIN_GQ || !ra.single || !rb.single || ra.reference != rb.reference {
            continue;
        }
        let k = (ra.pos / size) as usize;
        if counts.len() <= k {
            counts.resize(k + 1, [0; PATTERNS + 2]);
            totals.resize(k + 1, [0.0; SUMS]);
        }
        let living = people.at(ra.pos)?;
        let reliable = mask.as_mut().is_some_and(|m| m.has(ra.pos));
        let letter = chimp.get((ra.pos - 1) as usize).copied().unwrap_or(0);
        let Some(site) = classify(&ra, &rb, living, letter, reliable) else {
            counts[k][1] += 1;
            continue;
        };
        counts[k][0] += 1;
        let p = site.pattern();
        counts[k][2 + p] += 1;
        for (t, x) in totals[k].iter_mut().zip(sums(&site)) {
            *t += x;
        }
        if let Some(w) = sites.as_mut().filter(|_| p != 0 && p != PATTERNS - 1) {
            writeln!(
                w,
                "{}\t{}\t{}\t{}\t{}\t{}\t{}\t{:.4}",
                ra.pos, ra.reference as char, letter as char, site.derived as char, site.n, site.d, site.s, site.share
            )?;
        }
    }
    if let Some(mut w) = sites {
        w.flush()?;
    }
    a.finish()?;
    b.finish()?;
    people.finish()?;

    let chrom = String::from_utf8_lossy(&chrom);
    for (k, (c, t)) in counts.iter().zip(&totals).enumerate() {
        write!(out, "{chrom}\t{k}")?;
        for x in c {
            write!(out, "\t{x}")?;
        }
        for x in t {
            write!(out, "\t{x:.2}")?;
        }
        writeln!(out)?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::path::PathBuf;

    fn row(r: u8, alt: u8, g1: u8, g2: u8) -> Row {
        Row { pos: 1, reference: r, alt, single: true, gq: 60.0, g1, g2 }
    }

    fn tmp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("evo-three-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    #[test]
    fn classify_names_who_carries_the_newer_letter() {
        let both_ref = row(b'A', b'.', b'0', b'0');
        // nobody differs from the chimpanzee
        let none = classify(&both_ref, &both_ref, Living::Absent, b'A', true).unwrap();
        assert_eq!((none.pattern(), none.share), (0, 0.0));
        // the reference has the newer letter, and with no 1000 Genomes row so does every living person
        let all = classify(&both_ref, &both_ref, Living::Absent, b'G', true).unwrap();
        assert_eq!((all.derived, all.n, all.d, all.s, all.share), (b'A', 2, 2, 2, 1.0));
        // ... while both archaic genomes still carry the chimpanzee's letter: only us
        let old = row(b'A', b'G', b'1', b'1');
        let us = classify(&old, &old, Living::Absent, b'G', true).unwrap();
        assert_eq!((us.derived, us.n, us.d, us.s, us.pattern()), (b'A', 0, 0, 2, 2));
        // some living people carry the old letter again: 10 of 100 copies carry the chimpanzee's G
        let some = classify(&both_ref, &both_ref, Living::Snp { reference: b'A', alt: b'G', ac: 10, an: 100 }, b'G', true).unwrap();
        assert_eq!((some.s, some.share), (1, 0.9));
        // a Neandertal-only letter on one copy, and a Denisovan one on both
        let het = row(b'A', b'T', b'0', b'1');
        let n = classify(&het, &both_ref, Living::Absent, b'A', true).unwrap();
        assert_eq!((n.derived, n.n, n.d, n.s, n.pattern()), (b'T', 1, 0, 0, 9));
        let hom = row(b'A', b'T', b'1', b'1');
        let d = classify(&both_ref, &hom, Living::Absent, b'A', true).unwrap();
        assert_eq!(d.pattern(), 6);
        // shared with some living people, through the 1000 Genomes alternative letter
        let shared = classify(&hom, &both_ref, Living::Snp { reference: b'A', alt: b'T', ac: 1, an: 4 }, b'A', true).unwrap();
        assert_eq!((shared.n, shared.s, shared.share), (2, 1, 0.25));
        // everyone carries it
        assert_eq!(classify(&hom, &hom, Living::Snp { reference: b'A', alt: b'T', ac: 4, an: 4 }, b'A', true).unwrap().pattern(), 26);
        // a 1000 Genomes row in which nobody carries the alternative is the same as no row
        assert_eq!(
            classify(&both_ref, &both_ref, Living::Snp { reference: b'A', alt: b'C', ac: 0, an: 4 }, b'A', true).unwrap().pattern(),
            0
        );
    }

    #[test]
    fn classify_skips_what_cannot_be_read() {
        let r = row(b'A', b'.', b'0', b'0');
        assert_eq!(classify(&r, &r, Living::Absent, b'A', false), None, "outside the reliable mask");
        assert_eq!(classify(&r, &r, Living::Absent, 0, true), None, "no chimpanzee letter");
        assert_eq!(classify(&r, &r, Living::Absent, b'N', true), None);
        assert_eq!(classify(&r, &r, Living::Unclear, b'A', true), None);
        assert_eq!(
            classify(&r, &r, Living::Snp { reference: b'C', alt: b'A', ac: 1, an: 2 }, b'A', true),
            None,
            "a different reference letter"
        );
        let t = row(b'A', b'T', b'1', b'1');
        assert_eq!(classify(&t, &r, Living::Absent, b'G', true), None, "three letters: A, G and T");
        let bad = row(b'A', b'.', b'1', b'1');
        assert_eq!(classify(&bad, &r, Living::Absent, b'A', true), None, "a genotype naming a letter that is not there");
    }

    #[test]
    fn sums_are_chances_that_two_copies_differ() {
        let s = Site { derived: b'T', n: 1, d: 2, s: 1, share: 0.25 };
        let x = sums(&s);
        assert_eq!(x[0], 0.25 * 0.5 + 0.75 * 0.5);
        assert_eq!(x[1], 0.25 * 0.0 + 0.75 * 1.0);
        assert_eq!(x[2], 0.5);
        assert_eq!(&x[3..7], &[0.25, 0.5, 1.0, 2.0 * 0.25 * 0.75]);
        assert_eq!(&x[7..], &[1.0, 0.0]);
    }

    #[test]
    fn people_rows_and_their_numbers() {
        assert_eq!(info_number(b"AC=12;AF=0.1;AN=5008", b"AN"), Some(5008));
        assert_eq!(info_number(b"XAC=1;AC=3", b"AC"), Some(3));
        assert_eq!(info_number(b"AC=;AN=2", b"AC"), None);
        assert_eq!(info_number(b"AC=1,2", b"AC"), None);
        let p = |s: &str| parse_people(s.as_bytes());
        assert!(p("#CHROM\tPOS").is_none());
        assert!(p("21\t5\t.\tA").is_none());
        let snp = p("21\t5\t.\tA\tG\t100\tPASS\tAC=1;AN=10\tGT\t0|1").unwrap();
        assert_eq!((snp.pos, snp.living, snp.snp), (5, Living::Snp { reference: b'A', alt: b'G', ac: 1, an: 10 }, true));
        assert!(!p("21\t5\t.\tAT\tA\t100\tPASS\tAC=1;AN=10").unwrap().snp, "an indel leaves the letter alone");
        assert_eq!(p("21\t5\t.\tA\tG,T\t100\tPASS\tAC=1,1;AN=10").unwrap().living, Living::Unclear);
        assert_eq!(p("21\t5\t.\tA\tG\t100\tPASS\tAF=0.1").unwrap().living, Living::Unclear, "no counts");
    }

    #[test]
    fn mask_spans_are_zero_based_and_read_in_order() {
        let d = tmp("mask");
        let bed = d.join("m.bed");
        fs::write(&bed, "chr2\t0\t100\tstrict\nchr1\t10\t20\tstrict\nchr1\t5\t8\tstrict\n1\t30\t31\n").unwrap();
        let mut m = Mask::load(bed.to_str().unwrap(), b"1").unwrap();
        let inside: Vec<u64> = (1..40).filter(|&p| m.has(p)).collect();
        assert_eq!(inside, [6, 7, 8, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 31]);
        fs::remove_dir_all(d).unwrap();
    }

    #[test]
    fn chimp_letters_per_chromosome() {
        let d = tmp("chimp");
        let axt = "##header\n\
                   0 chr21 3 7 chr21 1 4 + 100\nAC-GTA\nAcTG-T\n\n\
                   1 chr21_gl_random 1 2 x 1 2 + 5\nAA\nAA\n\n\
                   2 chrX 2 3 chrX 1 2 - 50\nAG\nTT\n\n";
        chimp(axt.as_bytes(), &d).unwrap();
        assert_eq!(fs::read(d.join("21.bin")).unwrap(), [0, 0, b'A', b'C', b'G', 0, b'T']);
        assert_eq!(fs::read(d.join("X.bin")).unwrap(), [0, b'T', b'T']);
        assert!(!d.join("21_gl_random.bin").exists());
        for (bad, why) in [
            ("0 chr1 1 1 x 1 1 + 1\nA\nA\n\n0 chr2 1 1 x 1 1 + 1\nA\nA\n\n0 chr1 5 5 x 1 1 + 1\nA\nA\n", "appears twice"),
            ("0 chr1 1 1 x 1 1 + 1\nA\n", "ends early"),
            ("0 chr1 1\nA\nA\n", "short header"),
            ("0 chr1 0 1 x 1 1 + 1\nA\nA\n", "bad start"),
            ("0 chr1 1 2 x 1 1 + 1\nAA\nA\n", "bad start"),
        ] {
            let e = chimp(bad.as_bytes(), &d).unwrap_err();
            assert!(e.to_string().contains(why), "{e}");
        }
        fs::remove_dir_all(d).unwrap();
    }

    const HEAD: &str = "##fileformat=VCFv4.1\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tX\n";

    fn arch(pos: u64, r: &str, a: &str, gt: &str, gq: u32) -> String {
        format!("21\t{pos}\t.\t{r}\t{a}\t.\t.\t.\tGT:GQ\t{gt}:{gq}\n")
    }

    fn people(pos: u64, r: &str, a: &str, ac: u32, an: u32) -> String {
        format!("21\t{pos}\t.\t{r}\t{a}\t100\tPASS\tAC={ac};AN={an}\tGT\t0|1\n")
    }

    struct Fixture {
        dir: PathBuf,
    }

    impl Fixture {
        fn new(name: &str, altai: &[String], deni: &[String], living: &[String], chimp: &[u8]) -> Fixture {
            let dir = tmp(name);
            let gz = |f: &str, body: String| fs::write(dir.join(f), crate::gzip::gzip(body.as_bytes())).unwrap();
            gz("a.vcf.gz", format!("{HEAD}{}", altai.concat()));
            gz("d.vcf.gz", format!("{HEAD}{}", deni.concat()));
            fs::write(dir.join("a.vcf"), format!("{HEAD}{}", altai.concat())).unwrap();
            fs::write(dir.join("d.vcf"), format!("{HEAD}{}", deni.concat())).unwrap();
            gz("p.vcf.gz", format!("{HEAD}{}", living.concat()));
            fs::write(dir.join("mask.bed"), "chr21\t0\t8\tstrict\nchr21\t9\t3000000\tstrict\nchr22\t0\t9\tstrict\n").unwrap();
            fs::write(dir.join("21.bin"), chimp).unwrap();
            Fixture { dir }
        }

        fn path(&self, f: &str) -> String {
            self.dir.join(f).to_str().unwrap().to_string()
        }

        fn run(&self, size: u64, sites: bool) -> io::Result<(String, String)> {
            self.run_from("a.vcf.gz", "d.vcf.gz", None, size, sites)
        }

        /// The same, from compact copies of the two archaic genomes, read against `reference`.
        fn run_compact(&self, reference: &[(u64, u8)], size: u64) -> io::Result<(String, String)> {
            let refs = self.dir.join("ref");
            fs::create_dir_all(&refs).unwrap();
            let mut letters = vec![b'N'; reference.iter().map(|&(p, _)| p as usize).max().unwrap_or(0)];
            for &(p, c) in reference {
                letters[(p - 1) as usize] = c;
            }
            fs::write(refs.join("21.bin"), letters).unwrap();
            for who in ["a", "d"] {
                let text = fs::read(self.dir.join(format!("{who}.vcf"))).unwrap();
                calls::compact(text.as_slice(), &refs, &self.dir.join(who), &mut Vec::new()).unwrap();
            }
            self.run_from("a/21.calls", "d/21.calls", Some(refs.to_str().unwrap()), size, true)
        }

        fn run_from(&self, altai: &str, deni: &str, reference: Option<&str>, size: u64, sites: bool) -> io::Result<(String, String)> {
            let (a, d, p, m, c) = (self.path(altai), self.path(deni), self.path("p.vcf.gz"), self.path("mask.bed"), self.path("21.bin"));
            let files = Files { altai: &a, denisova: &d, people: &p, mask: &m, chimp: &c, reference };
            let sites_path = self.dir.join("sites.tsv");
            let mut out = Vec::new();
            run(&files, size, sites.then_some(sites_path.as_path()), &mut out)?;
            let s = if sites { fs::read_to_string(sites_path).unwrap() } else { String::new() };
            Ok((String::from_utf8(out).unwrap(), s))
        }
    }

    impl Drop for Fixture {
        fn drop(&mut self) {
            let _ = fs::remove_dir_all(&self.dir);
        }
    }

    fn fields(line: &str) -> Vec<String> {
        line.split('\t').map(String::from).collect()
    }

    #[test]
    fn run_walks_the_four_genomes_together() {
        //            positions:   1    2    3    4    5    6    7    8    9    10
        let chimp: &[u8] = &[b'A', b'C', b'G', b'T', b'A', b'C', b'G', b'T', b'A', 0];
        let altai = [
            arch(1, "A", ".", "0/0", 60),  // same everywhere: pattern 0
            arch(2, "T", ".", "0/0", 60),  // reference T, chimpanzee C: everyone's T is newer (26, not written)
            arch(3, "G", "A", "0/1", 60),  // Neandertal only, one copy: pattern 9
            arch(3, "G", "GA", "1/1", 60), // a second row for position 3: ignored
            arch(4, "T", ".", "0/0", 10),  // not confident
            arch(5, "A", "G", "1/1", 60),  // Neandertal both copies, Denisovan one, some people: 18 + 3 + 1 = 22
            arch(6, "C", ".", "0/0", 60),  // Denisovan has no row here
            arch(7, "G", ".", "0/0", 60),  // only some living people carry a newer letter, C: pattern 1
            arch(9, "A", ".", "0/0", 60),  // outside the mask: skipped
            arch(10, "C", ".", "0/0", 60), // no chimpanzee letter: skipped
            arch(1_000_001, "A", ".", "0/0", 60),
            arch(300_000_000, "A", ".", "0/0", 60), // past every chromosome
        ];
        let deni = [
            arch(1, "A", ".", "0/0", 50),
            arch(2, "T", ".", "0/0", 50),
            arch(3, "G", ".", "0/0", 50),
            arch(4, "T", ".", "0/0", 50),
            arch(5, "A", "G", "0/1", 50),
            arch(7, "G", ".", "0/0", 50),
            arch(9, "A", ".", "0/0", 50),
            arch(10, "C", ".", "0/0", 50),
            arch(1_000_001, "A", ".", "0/0", 50),
        ];
        let living = [people(5, "A", "G", 3, 10), people(5, "AT", "A", 1, 10), people(7, "G", "C", 2, 10)];
        let f = Fixture::new("run", &altai, &deni, &living, chimp);
        let (out, sites) = f.run(1_000_000, true).unwrap();
        let lines: Vec<&str> = out.lines().collect();
        assert_eq!(lines.len(), 2);
        let w0 = fields(lines[0]);
        assert_eq!(&w0[..4], ["21", "0", "5", "2"], "five letters compared, two skipped");
        let count = |p: usize| w0[4 + p].parse::<u64>().unwrap();
        assert_eq!((count(0), count(26), count(9), count(22)), (1, 1, 1, 1));
        // position 7: reference G = chimpanzee G, 2 of 10 copies of living people carry C: pattern 1
        assert_eq!(count(1), 1);
        assert_eq!(sites, "3\tG\tG\tA\t1\t0\t0\t0.0000\n5\tA\tA\tG\t2\t1\t1\t0.3000\n7\tG\tG\tC\t0\t0\t1\t0.2000\n");
        let sums: Vec<f64> = w0[4 + PATTERNS..].iter().map(|x| x.parse().unwrap()).collect();
        assert_eq!(sums.len(), SUMS);
        assert_eq!(sums[4], 0.5 + 1.0 + 1.0, "Neandertal against chimpanzee: positions 3, 5 and 2");
        assert_eq!(&fields(lines[1])[..4], ["21", "1", "0", "1"], "past the end of the chimpanzee letters");
        let (plain, _) = f.run(5, false).unwrap();
        assert_eq!(plain.lines().count(), 200_001, "one line per window, up to the last one used");
        // compact copies of the two archaic genomes give the same answer
        let reference =
            [(1, b'A'), (2, b'T'), (3, b'G'), (4, b'T'), (5, b'A'), (6, b'C'), (7, b'G'), (9, b'A'), (10, b'C'), (1_000_001, b'A')];
        assert_eq!(f.run_compact(&reference, 1_000_000).unwrap(), (out, sites));
    }

    #[test]
    fn run_stops_when_the_denisovan_ends_and_reports_bad_files() {
        let f = Fixture::new(
            "short",
            &[arch(1, "A", ".", "0/0", 60), arch(5, "A", ".", "0/0", 60)],
            &[arch(1, "A", ".", "0/0", 60)],
            &[],
            &[b'A'; 5],
        );
        let (out, _) = f.run(1_000_000, false).unwrap();
        assert_eq!(&fields(out.lines().next().unwrap())[..5], ["21", "0", "1", "0", "1"]);
        fs::write(f.dir.join("p.vcf.gz"), b"not gzip").unwrap();
        assert!(f.run(1_000_000, false).unwrap_err().to_string().contains("gzip -dc"));
        let empty = Fixture::new("empty", &[], &[], &[], &[]);
        assert_eq!(empty.run(1_000_000, false).unwrap().0, "");
        fs::remove_file(empty.dir.join("21.bin")).unwrap();
        assert!(empty.run(1_000_000, false).is_err(), "no chimpanzee letters");
    }
}
