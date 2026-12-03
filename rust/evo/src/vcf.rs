//! Counts over single-sample VCF files (the MPI-EVA archaic genomes: one row for every called site).
//!
//! `count`: per chromosome and window (1 Mb unless another size is given), confident calls (GQ >= 30), one-copy and two-copy differences
//!          from the reference (single-letter sites only).
//! `pair`:  walks two VCFs of the same chromosome together; per window: sites confident in both,
//!          A-vs-reference, B-vs-reference, A-vs-B (averaged over the four pairings of their two copies),
//!          and how often each one's own two copies differ.

use std::io::{self, BufRead, BufReader, Read, Write};
use std::process::{Command, Stdio};

const MIN_GQ: f64 = 30.0;
/// Positions at or beyond this are ignored (no human chromosome is this long).
const MAX_POS: u64 = 260_000_000;
pub const DEFAULT_WINDOW: u64 = 1_000_000;

/// One parsed data row (the chromosome name is returned separately, borrowed from the line).
struct Row {
    pos: u64,
    reference: u8,
    alt: u8,
    single: bool,
    gq: f64,
    g1: u8,
    g2: u8,
}

/// Parses a VCF data line (without its newline). Returns None for headers and malformed lines.
/// Also returns the chromosome name as a byte range of `line`.
fn parse(line: &[u8]) -> Option<(Row, &[u8])> {
    if line.first() == Some(&b'#') {
        return None;
    }
    // Split into the first nine tab-separated fields plus the rest (the single sample column).
    let mut f: [&[u8]; 10] = [&[]; 10];
    let mut rest = line;
    for slot in f.iter_mut().take(9) {
        let i = rest.iter().position(|&c| c == b'\t')?;
        *slot = &rest[..i];
        rest = &rest[i + 1..];
    }
    f[9] = rest;
    let sample = f[9];
    let gq = match sample.iter().rposition(|&c| c == b':') {
        Some(i) => leading_f64(&sample[i + 1..]),
        None => 0.0,
    };
    let g1 = *sample.first().unwrap_or(&0);
    let g2 = if sample.len() > 1 { *sample.get(2).unwrap_or(&0) } else { b'.' };
    let row = Row {
        pos: leading_u64(f[1]),
        reference: *f[3].first().unwrap_or(&0),
        alt: *f[4].first().unwrap_or(&0),
        single: f[3].len() == 1 && f[4].len() == 1, // "." as ALT counts as one letter
        gq,
        g1,
        g2,
    };
    Some((row, f[0]))
}

fn leading_u64(s: &[u8]) -> u64 {
    s.iter().take_while(|c| c.is_ascii_digit()).fold(0u64, |n, &c| n * 10 + (c - b'0') as u64)
}

fn leading_f64(s: &[u8]) -> f64 {
    let n = s.iter().take_while(|&&c| c.is_ascii_digit() || matches!(c, b'.' | b'-' | b'+' | b'e' | b'E')).count();
    std::str::from_utf8(&s[..n]).ok().and_then(|t| t.parse().ok()).unwrap_or(0.0)
}

fn allele(g: u8, r: &Row) -> u8 {
    if g == b'0' {
        r.reference
    } else {
        r.alt
    }
}

/// Reads lines into `buf` (newline stripped). Returns false at end of input.
fn next_line(reader: &mut impl BufRead, buf: &mut Vec<u8>) -> io::Result<bool> {
    buf.clear();
    if reader.read_until(b'\n', buf)? == 0 {
        return Ok(false);
    }
    while matches!(buf.last(), Some(b'\n' | b'\r')) {
        buf.pop();
    }
    Ok(true)
}

fn window(pos: u64, size: u64) -> Option<usize> {
    (pos < MAX_POS).then_some((pos / size) as usize)
}

/// Makes every vector at least k + 1 long.
fn grow<T: Default + Clone>(k: usize, vs: &mut [&mut Vec<T>]) {
    for v in vs.iter_mut() {
        if v.len() <= k {
            v.resize(k + 1, T::default());
        }
    }
}

pub fn count(input: impl Read, size: u64, out: &mut impl Write) -> io::Result<()> {
    let mut reader = BufReader::with_capacity(1 << 20, input);
    let (mut call, mut het, mut hom) = (Vec::<u64>::new(), Vec::<u64>::new(), Vec::<u64>::new());
    let mut chrom = Vec::new();
    let mut maxbin: Option<usize> = None;
    let mut line = Vec::with_capacity(1 << 12);
    while next_line(&mut reader, &mut line)? {
        let Some((a, name)) = parse(&line) else { continue };
        if a.gq < MIN_GQ {
            continue;
        }
        let Some(k) = window(a.pos, size) else { continue };
        if chrom != name {
            chrom = name.to_vec();
        }
        maxbin = maxbin.max(Some(k));
        grow(k, &mut [&mut call, &mut het, &mut hom]);
        call[k] += 1;
        if a.single {
            match (a.g1, a.g2) {
                (b'0', b'1') => het[k] += 1,
                (b'1', b'1') => hom[k] += 1,
                _ => {}
            }
        }
    }
    let chrom = String::from_utf8_lossy(&chrom);
    for k in 0..maxbin.map_or(0, |m| m + 1) {
        writeln!(out, "{chrom}\t{k}\t{}\t{}\t{}", call[k], het[k], hom[k])?;
    }
    Ok(())
}

pub fn pair(input: impl Read, other_gz: &str, size: u64, out: &mut impl Write) -> io::Result<()> {
    let mut child = Command::new("gzip").args(["-dc", other_gz]).stdout(Stdio::piped()).spawn()?;
    let mut rb = BufReader::with_capacity(1 << 20, child.stdout.take().expect("piped stdout"));
    let mut ra = BufReader::with_capacity(1 << 20, input);

    let (mut n, mut h_a, mut h_b) = (Vec::<u64>::new(), Vec::<u64>::new(), Vec::<u64>::new());
    let (mut a_ref, mut b_ref, mut a_b) = (Vec::<f64>::new(), Vec::<f64>::new(), Vec::<f64>::new());
    let mut chrom = Vec::new();
    let mut maxbin: Option<usize> = None;
    let (mut la, mut lb) = (Vec::with_capacity(1 << 12), Vec::with_capacity(1 << 12));

    // B is kept one parsed row ahead; `b` is None once B is exhausted.
    let mut b: Option<Row> = None;
    let advance_b = |rb: &mut BufReader<_>, lb: &mut Vec<u8>| -> io::Result<Option<Row>> {
        while next_line(rb, lb)? {
            if let Some((r, _)) = parse(lb) {
                return Ok(Some(r));
            }
        }
        Ok(None)
    };
    let mut b_done = false;
    match advance_b(&mut rb, &mut lb)? {
        Some(r) => b = Some(r),
        None => b_done = true,
    }

    while next_line(&mut ra, &mut la)? {
        let Some((a, name)) = parse(&la) else { continue };
        while !b_done && b.as_ref().is_some_and(|r| r.pos < a.pos) {
            match advance_b(&mut rb, &mut lb)? {
                Some(r) => b = Some(r),
                None => b_done = true,
            }
        }
        if b_done {
            break;
        }
        let bb = b.as_ref().expect("b present while not done");
        if bb.pos != a.pos || a.gq < MIN_GQ || bb.gq < MIN_GQ || !a.single || !bb.single || a.reference != bb.reference {
            continue;
        }
        let Some(k) = window(a.pos, size) else { continue };
        if chrom != name {
            chrom = name.to_vec();
        }
        maxbin = maxbin.max(Some(k));
        grow(k, &mut [&mut n, &mut h_a, &mut h_b]);
        grow(k, &mut [&mut a_ref, &mut b_ref, &mut a_b]);
        let (a1, a2, b1, b2) = (allele(a.g1, &a), allele(a.g2, &a), allele(bb.g1, bb), allele(bb.g2, bb));
        let ne = |x: u8, y: u8| (x != y) as u32 as f64;
        n[k] += 1;
        a_ref[k] += (ne(a1, a.reference) + ne(a2, a.reference)) / 2.0;
        b_ref[k] += (ne(b1, bb.reference) + ne(b2, bb.reference)) / 2.0;
        a_b[k] += (ne(a1, b1) + ne(a1, b2) + ne(a2, b1) + ne(a2, b2)) / 4.0;
        h_a[k] += (a1 != a2) as u64;
        h_b[k] += (b1 != b2) as u64;
    }
    drop(rb); // stop reading B; gzip may exit with SIGPIPE, which is expected
    let _ = child.wait();

    let chrom = String::from_utf8_lossy(&chrom);
    for k in 0..maxbin.map_or(0, |m| m + 1) {
        writeln!(out, "{chrom}\t{k}\t{}\t{:.1}\t{:.1}\t{:.2}\t{}\t{}", n[k], a_ref[k], b_ref[k], a_b[k], h_a[k], h_b[k])?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    const HEAD: &str = "##fileformat=VCFv4.1\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tAltai\n";

    fn run_count(body: &str) -> String {
        let mut out = Vec::new();
        count(format!("{HEAD}{body}").as_bytes(), DEFAULT_WINDOW, &mut out).unwrap();
        String::from_utf8(out).unwrap()
    }

    #[test]
    fn counts_confident_single_letter_differences() {
        let body = "21\t9411239\t.\tG\t.\t.\t.\t.\tGT:DP:A:C:G:T:PP:GQ\t0/0:20:0:0:20:0:0:60\n\
                    21\t9411240\t.\tC\tT\t.\t.\t.\tGT:DP:A:C:G:T:PP:GQ\t0/1:20:0:10:0:10:0:45\n\
                    21\t9411241\t.\tA\tG\t.\t.\t.\tGT:DP:A:C:G:T:PP:GQ\t1/1:20:0:0:20:0:0:99\n\
                    21\t9411242\t.\tA\tG\t.\t.\t.\tGT:DP:A:C:G:T:PP:GQ\t1/1:20:0:0:20:0:0:12\n\
                    21\t9411243\t.\tAT\tA\t.\t.\t.\tGT:DP:A:C:G:T:PP:GQ\t1/1:20:0:0:20:0:0:99\n";
        // window 9: four confident calls (the indel counts as a call but not as a difference), one het, one hom
        let out = run_count(body);
        let last = out.lines().last().unwrap();
        assert_eq!(last, "21\t9\t4\t1\t1");
        assert_eq!(out.lines().count(), 10);
    }

    #[test]
    fn empty_input_prints_nothing() {
        assert_eq!(run_count(""), "");
    }

    #[test]
    fn parse_handles_missing_gq_and_short_genotype() {
        let (r, chrom) = parse(b"X\t5\t.\tA\t.\t.\t.\t.\tGT\t0").unwrap();
        assert_eq!(chrom, b"X");
        assert_eq!((r.pos, r.gq, r.g1, r.g2), (5, 0.0, b'0', b'.'));
        assert!(parse(b"#CHROM\tPOS").is_none());
        assert!(parse(b"1\t2\t3").is_none());
    }
}
