//! Counts over single-sample VCF files (the MPI-EVA archaic genomes: one row for every called site).
//!
//! `count`: per chromosome and window (1 Mb unless another size is given), confident calls (GQ >= 30), one-copy and two-copy differences
//!          from the reference (single-letter sites only).
//! `pair`:  walks two VCFs of the same chromosome together; per window: sites confident in both,
//!          A-vs-reference, B-vs-reference, A-vs-B (averaged over the four pairings of their two copies),
//!          and how often each one's own two copies differ.

use std::fs;
use std::io::{self, BufRead, BufReader, Read, Write};
use std::process::{Child, Command, Stdio};

pub(crate) const MIN_GQ: f64 = 30.0;
/// Positions at or beyond this are ignored (no human chromosome is this long).
pub(crate) const MAX_POS: u64 = 260_000_000;
pub const DEFAULT_WINDOW: u64 = 1_000_000;

/// One parsed data row (the chromosome name is returned separately, borrowed from the line).
#[derive(Clone, Copy)]
pub(crate) struct Row {
    pub(crate) pos: u64,
    pub(crate) reference: u8,
    pub(crate) alt: u8,
    pub(crate) single: bool,
    pub(crate) gq: f64,
    pub(crate) g1: u8,
    pub(crate) g2: u8,
}

/// Parses a VCF data line (without its newline). Returns None for headers and malformed lines.
/// Also returns the chromosome name as a byte range of `line`.
pub(crate) fn parse(line: &[u8]) -> Option<(Row, &[u8])> {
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

pub(crate) fn leading_u64(s: &[u8]) -> u64 {
    s.iter().take_while(|c| c.is_ascii_digit()).fold(0u64, |n, &c| n * 10 + (c - b'0') as u64)
}

fn leading_f64(s: &[u8]) -> f64 {
    let n = s.iter().take_while(|&&c| c.is_ascii_digit() || matches!(c, b'.' | b'-' | b'+' | b'e' | b'E')).count();
    std::str::from_utf8(&s[..n]).ok().and_then(|t| t.parse().ok()).unwrap_or(0.0)
}

pub(crate) fn allele(g: u8, r: &Row) -> u8 {
    if g == b'0' {
        r.reference
    } else {
        r.alt
    }
}

/// Reads lines into `buf` (newline stripped). Returns false at end of input.
pub(crate) fn next_line(reader: &mut impl BufRead, buf: &mut Vec<u8>) -> io::Result<bool> {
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

/// A file being read, through `gzip -dc` when its name ends in .gz, or an input already open.
pub(crate) struct Input<'a> {
    reader: Box<dyn BufRead + 'a>,
    child: Option<Child>,
    path: String,
    pub(crate) ended: bool,
}

impl<'a> Input<'a> {
    pub(crate) fn open(path: &str) -> io::Result<Input<'static>> {
        let (reader, child): (Box<dyn BufRead>, _) = if path.ends_with(".gz") {
            let mut child = Command::new("gzip").args(["-dc", path]).stdout(Stdio::piped()).spawn()?;
            let out = child.stdout.take().expect("piped stdout");
            (Box::new(BufReader::with_capacity(1 << 20, out)), Some(child))
        } else {
            (Box::new(BufReader::with_capacity(1 << 20, fs::File::open(path)?)), None)
        };
        Ok(Input { reader, child, path: path.into(), ended: false })
    }

    pub(crate) fn from_read(input: impl Read + 'a) -> Input<'a> {
        Input { reader: Box::new(BufReader::with_capacity(1 << 20, input)), child: None, path: String::new(), ended: false }
    }

    pub(crate) fn line(&mut self, buf: &mut Vec<u8>) -> io::Result<bool> {
        let more = next_line(&mut self.reader, buf)?;
        self.ended |= !more;
        Ok(more)
    }

    /// Stops reading. A file read to its end must have been decompressed without error; one left early may see
    /// gzip stop on a broken pipe, which is expected.
    pub(crate) fn finish(self) -> io::Result<()> {
        let Input { reader, child, path, ended } = self;
        drop(reader);
        if let Some(mut c) = child {
            let status = c.wait()?;
            if ended && !status.success() {
                return Err(io::Error::other(format!("gzip -dc {path} failed ({status})")));
            }
        }
        Ok(())
    }
}

/// The rows of one genome, in order of position: from its VCF, or from its compact copy (calls.rs).
pub(crate) trait Source {
    /// The next row; None at the end. A compact copy gives only confident rows; a VCF gives every row.
    fn next_row(&mut self) -> io::Result<Option<Row>>;
    /// The chromosome of the last row given.
    fn chrom(&self) -> &[u8];
    /// Stops reading, reporting a file that could not be read to its end.
    fn finish(self: Box<Self>) -> io::Result<()>;
}

/// The rows of a VCF; lines that are not data rows are passed over.
pub(crate) struct VcfRows<'a> {
    input: Input<'a>,
    line: Vec<u8>,
    chrom: Vec<u8>,
}

impl<'a> VcfRows<'a> {
    pub(crate) fn new(input: Input<'a>) -> VcfRows<'a> {
        VcfRows { input, line: Vec::with_capacity(1 << 12), chrom: Vec::new() }
    }
}

impl Source for VcfRows<'_> {
    fn next_row(&mut self) -> io::Result<Option<Row>> {
        while self.input.line(&mut self.line)? {
            if let Some((row, name)) = parse(&self.line) {
                if self.chrom != name {
                    self.chrom = name.to_vec();
                }
                return Ok(Some(row));
            }
        }
        Ok(None)
    }

    fn chrom(&self) -> &[u8] {
        &self.chrom
    }

    fn finish(self: Box<Self>) -> io::Result<()> {
        self.input.finish()
    }
}

pub(crate) fn count(src: &mut dyn Source, size: u64, out: &mut impl Write) -> io::Result<()> {
    let (mut call, mut het, mut hom) = (Vec::<u64>::new(), Vec::<u64>::new(), Vec::<u64>::new());
    let mut chrom = Vec::new();
    let mut maxbin: Option<usize> = None;
    while let Some(a) = src.next_row()? {
        if a.gq < MIN_GQ {
            continue;
        }
        let Some(k) = window(a.pos, size) else { continue };
        if chrom != src.chrom() {
            chrom = src.chrom().to_vec();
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

pub(crate) fn pair(a: Box<dyn Source + '_>, b: Box<dyn Source + '_>, size: u64, out: &mut impl Write) -> io::Result<()> {
    let (mut a, mut b) = (a, b);
    let (mut n, mut h_a, mut h_b) = (Vec::<u64>::new(), Vec::<u64>::new(), Vec::<u64>::new());
    let (mut a_ref, mut b_ref, mut a_b) = (Vec::<f64>::new(), Vec::<f64>::new(), Vec::<f64>::new());
    let mut chrom = Vec::new();
    let mut maxbin: Option<usize> = None;

    // B is kept one row ahead; None once B is exhausted.
    let mut next_b = b.next_row()?;
    while let Some(ra) = a.next_row()? {
        while next_b.is_some_and(|r| r.pos < ra.pos) {
            next_b = b.next_row()?;
        }
        let Some(bb) = next_b else { break };
        if bb.pos != ra.pos || ra.gq < MIN_GQ || bb.gq < MIN_GQ || !ra.single || !bb.single || ra.reference != bb.reference {
            continue;
        }
        let Some(k) = window(ra.pos, size) else { continue };
        if chrom != a.chrom() {
            chrom = a.chrom().to_vec();
        }
        maxbin = maxbin.max(Some(k));
        grow(k, &mut [&mut n, &mut h_a, &mut h_b]);
        grow(k, &mut [&mut a_ref, &mut b_ref, &mut a_b]);
        let (a1, a2, b1, b2) = (allele(ra.g1, &ra), allele(ra.g2, &ra), allele(bb.g1, &bb), allele(bb.g2, &bb));
        let ne = |x: u8, y: u8| (x != y) as u32 as f64;
        n[k] += 1;
        a_ref[k] += (ne(a1, ra.reference) + ne(a2, ra.reference)) / 2.0;
        b_ref[k] += (ne(b1, bb.reference) + ne(b2, bb.reference)) / 2.0;
        a_b[k] += (ne(a1, b1) + ne(a1, b2) + ne(a2, b1) + ne(a2, b2)) / 4.0;
        h_a[k] += (a1 != a2) as u64;
        h_b[k] += (b1 != b2) as u64;
    }
    // if A ended first, B's gzip may stop on a broken pipe, which is expected; a B read to its end must be whole
    a.finish()?;
    b.finish()?;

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

    fn vcf_rows(text: &[u8]) -> Box<dyn Source + '_> {
        Box::new(VcfRows::new(Input::from_read(text)))
    }

    fn run_count(body: &str) -> String {
        let mut out = Vec::new();
        count(&mut VcfRows::new(Input::from_read(format!("{HEAD}{body}").as_bytes())), DEFAULT_WINDOW, &mut out).unwrap();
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

    fn row(pos: u64, r: &str, a: &str, gt: &str, gq: u32) -> String {
        format!("21\t{pos}\t.\t{r}\t{a}\t.\t.\t.\tGT:GQ\t{gt}:{gq}\n")
    }

    /// Runs `pair` with A as text and B written gzipped to a temporary file.
    fn run_pair(name: &str, a: &str, b: &str, size: u64) -> io::Result<String> {
        let path = std::env::temp_dir().join(format!("evo-pair-{name}-{}.vcf.gz", std::process::id()));
        std::fs::write(&path, crate::gzip::gzip(format!("{HEAD}{b}").as_bytes())).unwrap();
        let mut out = Vec::new();
        let a = format!("{HEAD}{a}");
        let r = pair(vcf_rows(a.as_bytes()), Box::new(VcfRows::new(Input::open(path.to_str().unwrap()).unwrap())), size, &mut out);
        std::fs::remove_file(&path).unwrap();
        r.map(|_| String::from_utf8(out).unwrap())
    }

    #[test]
    fn pair_compares_only_sites_confident_in_both() {
        let a = [
            row(5, "A", "G", "0/1", 40),   // both confident: A het, B hom alt
            row(7, "C", ".", "0/0", 40),   // not in B
            row(9, "T", "C", "1/1", 10),   // A not confident
            row(11, "G", "T", "1/1", 50),  // B not confident
            row(13, "A", "AT", "1/1", 50), // an indel in A
            row(15, "C", "A", "1/1", 50),  // B says the reference letter is different
            row(1_000_020, "G", ".", "0/0", 50),
            row(300_000_000, "G", ".", "0/0", 50), // past every chromosome: ignored
        ]
        .concat();
        let b = [
            row(3, "A", ".", "0/0", 99), // only in B
            row(5, "A", "G", "1/1", 60),
            row(9, "T", "C", "1/1", 60),
            row(11, "G", "T", "1/1", 20),
            row(13, "A", "T", "1/1", 50),
            row(15, "G", "A", "1/1", 50),
            row(1_000_020, "G", "C", "0/1", 50),
            row(300_000_000, "G", ".", "0/0", 50),
        ]
        .concat();
        let out = run_pair("mix", &a, &b, DEFAULT_WINDOW).unwrap();
        // window 0: one site; A differs from the reference on one copy of two, B on both,
        // A vs B: copies (A,G) vs (G,G) differ in 2 of 4 pairings; A is mixed, B is not
        // window 1: A matches the reference, B is mixed
        assert_eq!(out, "21\t0\t1\t0.5\t1.0\t0.50\t1\t0\n21\t1\t1\t0.0\t0.5\t0.50\t0\t1\n");
    }

    #[test]
    fn pair_stops_when_b_ends_and_handles_empty_inputs() {
        let a = [row(5, "A", ".", "0/0", 40), row(2_000_000, "A", ".", "0/0", 40)].concat();
        let b = row(5, "A", ".", "0/0", 40);
        assert_eq!(run_pair("short", &a, &b, DEFAULT_WINDOW).unwrap(), "21\t0\t1\t0.0\t0.0\t0.00\t0\t0\n");
        assert_eq!(run_pair("emptyb", &a, "", DEFAULT_WINDOW).unwrap(), "");
        // A ends long before B: B is not read to the end, and that is fine
        let long_b: String = (1..20_000).map(|p| row(p, "A", ".", "0/0", 40)).collect();
        assert_eq!(run_pair("emptya", "", &long_b, 10).unwrap(), "");
    }

    #[test]
    fn pair_reports_a_b_file_it_cannot_read() {
        let mut out = Vec::new();
        let b = Box::new(VcfRows::new(Input::open("/nonexistent/evo-test.vcf.gz").unwrap()));
        let e = pair(vcf_rows(HEAD.as_bytes()), b, DEFAULT_WINDOW, &mut out).unwrap_err();
        assert!(e.to_string().contains("gzip -dc /nonexistent/evo-test.vcf.gz failed"), "{e}");
    }

    #[test]
    fn count_skips_far_positions_and_uses_the_window_size() {
        let body = [row(5, "A", "G", "0/1", 40), row(25, "A", "G", "1/1", 40), row(300_000_000, "A", "G", "1/1", 40)].concat();
        let mut out = Vec::new();
        count(&mut VcfRows::new(Input::from_read(format!("{HEAD}{body}").as_bytes())), 10, &mut out).unwrap();
        assert_eq!(String::from_utf8(out).unwrap(), "21\t0\t1\t1\t0\n21\t1\t0\t0\t0\n21\t2\t1\t0\t1\n");
    }

    #[test]
    fn leading_numbers_stop_at_the_first_other_character() {
        assert_eq!((leading_u64(b"123abc"), leading_u64(b"")), (123, 0));
        assert_eq!((leading_f64(b"45.5\n"), leading_f64(b"x"), leading_f64(b"1e")), (45.5, 0.0, 0.0));
    }
}
