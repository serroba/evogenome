//! Genome letters at two bits each: `<build>/<slug>/seq/<chrom>.seq2`, a quarter of the one-byte `.seq`.
//!
//! A, C, G and T are almost every letter of a genome. The rest (stretches of unknown letters, N, and the odd
//! ambiguity code such as R or Y) are few: at most a few hundred stretches on any chromosome. So the letters are
//! packed two bits each, and every stretch of anything else is listed once, with the byte itself. Any byte at all
//! round-trips, so the file always unpacks to exactly the `.seq` it was made from.
//!
//!   bytes 0..8      "EVOSEQ2\0"
//!   bytes 8..12     the number of letters, n (u32, little-endian)
//!   bytes 12..16    the number of stretches that are not A, C, G or T, k (u32, little-endian)
//!   then k × 9 bytes, in order and not overlapping: start (u32), length (u32), the byte
//!   then ceil(n / 4) bytes: four letters a byte, the first in the two highest bits; A=0, C=1, G=2, T=3, and 0
//!   inside a listed stretch
//!
//! The letters of [a, b) start at byte 16 + 9k + a / 4, so a reader fetches the header and list once, then only
//! the bytes of the stretch it shows (web/src/data.ts). It is the idea of UCSC's .2bit, kept lossless: .2bit
//! turns every ambiguity code into N.
//!
//! `evo build letters` writes one `.seq2` next to every `.seq` under <build>/*/seq/ and checks it unpacks to the
//! same letters. A file is kept if it is newer than its `.seq` and than evo, unless --force.
//! <build> is $EVOGENOME_DATA_DIR/build/v0.

use std::fs;
use std::io::{self, Seek, SeekFrom, Write};
use std::path::{Path, PathBuf};

use crate::build_calls::{clock, thousands};
use crate::jobs;

pub const MAGIC: &[u8; 8] = b"EVOSEQ2\0";
const HEAD: usize = 16;
const RUN: usize = 9;

fn bad(msg: impl Into<String>) -> io::Error {
    io::Error::new(io::ErrorKind::InvalidData, msg.into())
}

fn code(b: u8) -> Option<u8> {
    match b {
        b'A' => Some(0),
        b'C' => Some(1),
        b'G' => Some(2),
        b'T' => Some(3),
        _ => None,
    }
}

/// The stretches of `letters` that are not A, C, G or T: (start, length, byte).
fn stretches(letters: &[u8]) -> Vec<(u32, u32, u8)> {
    let mut out: Vec<(u32, u32, u8)> = Vec::new();
    for (i, &b) in letters.iter().enumerate() {
        if code(b).is_some() {
            continue;
        }
        match out.last_mut() {
            Some((s, l, x)) if *x == b && (*s + *l) as usize == i => *l += 1,
            _ => out.push((i as u32, 1, b)),
        }
    }
    out
}

/// The whole `.seq2` file for `letters`.
pub fn pack(letters: &[u8]) -> io::Result<Vec<u8>> {
    let n = u32::try_from(letters.len()).map_err(|_| bad("more than 4,294,967,295 letters"))?;
    let runs = stretches(letters);
    let mut out = Vec::with_capacity(HEAD + RUN * runs.len() + letters.len().div_ceil(4));
    out.extend_from_slice(MAGIC);
    out.extend_from_slice(&n.to_le_bytes());
    out.extend_from_slice(&(runs.len() as u32).to_le_bytes());
    for (s, l, b) in &runs {
        out.extend_from_slice(&s.to_le_bytes());
        out.extend_from_slice(&l.to_le_bytes());
        out.push(*b);
    }
    for four in letters.chunks(4) {
        let mut byte = 0u8;
        for (j, &b) in four.iter().enumerate() {
            byte |= code(b).unwrap_or(0) << (6 - 2 * j);
        }
        out.push(byte);
    }
    Ok(out)
}

/// The letters of a whole `.seq2` file.
pub fn unpack(file: &[u8]) -> io::Result<Vec<u8>> {
    let word = |at: usize| file.get(at..at + 4).map(|w| u32::from_le_bytes([w[0], w[1], w[2], w[3]]));
    if file.get(..8) != Some(MAGIC) {
        return Err(bad("not a .seq2 file"));
    }
    let (n, k) = (word(8).ok_or_else(|| bad("short header"))? as usize, word(12).ok_or_else(|| bad("short header"))? as usize);
    let body = HEAD + RUN * k;
    if file.len() != body + n.div_ceil(4) {
        return Err(bad(format!("{} bytes, not the {} its header says", file.len(), body + n.div_ceil(4))));
    }
    const ACGT: [u8; 4] = *b"ACGT";
    let mut out: Vec<u8> = file[body..].iter().flat_map(|&b| [b >> 6, b >> 4 & 3, b >> 2 & 3, b & 3].map(|c| ACGT[c as usize])).collect();
    out.truncate(n);
    let mut end = 0;
    for r in 0..k {
        let at = HEAD + RUN * r;
        let (s, l) = (word(at).unwrap_or(0) as usize, word(at + 4).unwrap_or(0) as usize);
        if s < end || s + l > n {
            return Err(bad(format!("stretch {r} is out of order or past the end")));
        }
        out[s..s + l].fill(file[at + 8]);
        end = s + l;
    }
    Ok(out)
}

/// A chromosome's letters from <seqdir>/<name>.seq2, or from the one-byte <name>.seq when the .seq2 is missing or
/// older than it.
pub fn read(seqdir: &Path, name: &str) -> io::Result<Vec<u8>> {
    let (one, two) = (seqdir.join(format!("{name}.seq")), seqdir.join(format!("{name}.seq2")));
    let made = |f: &Path| fs::metadata(f).and_then(|m| m.modified()).ok();
    let packed_is_current = two.exists() && (!one.exists() || made(&two) >= made(&one));
    let path = if packed_is_current { &two } else { &one };
    let bytes = fs::read(path).map_err(|e| io::Error::new(e.kind(), format!("{}: {e}", path.display())))?;
    if packed_is_current {
        unpack(&bytes).map_err(|e| io::Error::new(e.kind(), format!("{}: {e}", path.display())))
    } else {
        Ok(bytes)
    }
}

/// Writes `bytes` to `path`, skipping blocks of zeros so they take no disk space where the file system allows
/// (a long stretch of N packs to zeros).
fn write_sparse(path: &Path, bytes: &[u8]) -> io::Result<()> {
    let mut f = fs::File::create(path)?;
    for block in bytes.chunks(1 << 16) {
        if block.iter().all(|&b| b == 0) {
            f.seek(SeekFrom::Current(block.len() as i64))?;
        } else {
            f.write_all(block)?;
        }
    }
    f.set_len(bytes.len() as u64)?;
    f.sync_all()
}

#[derive(Debug, Clone)]
pub struct Options {
    pub force: bool,
    pub jobs: usize,
}

impl Default for Options {
    fn default() -> Self {
        Options { force: false, jobs: 4 }
    }
}

/// Every `.seq` under <build>/*/seq/, in order.
fn sequences(build: &Path) -> io::Result<Vec<PathBuf>> {
    let mut out = Vec::new();
    for org in fs::read_dir(build)? {
        let dir = org?.path().join("seq");
        if !dir.is_dir() {
            continue;
        }
        for f in fs::read_dir(&dir)? {
            let f = f?.path();
            if f.extension().is_some_and(|e| e == "seq") {
                out.push(f);
            }
        }
    }
    out.sort();
    Ok(out)
}

/// Packs one `.seq`, unless its `.seq2` is up to date. Returns the sizes (letters, packed bytes) when it ran.
fn pack_one(seq: &Path, force: bool) -> io::Result<Option<(u64, u64)>> {
    let dest = seq.with_extension("seq2");
    let made = |f: &Path| fs::metadata(f).and_then(|m| m.modified()).ok();
    let newest_input = made(seq).max(made(&std::env::current_exe()?));
    if !force && dest.exists() && made(&dest) >= newest_input {
        return Ok(None);
    }
    let letters = fs::read(seq)?;
    let packed = pack(&letters)?;
    let part = dest.with_extension("seq2.part");
    write_sparse(&part, &packed)?;
    if unpack(&fs::read(&part)?)? != letters {
        fs::remove_file(&part)?;
        return Err(bad(format!("{}: the packed letters do not unpack to the same", seq.display())));
    }
    fs::rename(&part, &dest)?;
    Ok(Some((letters.len() as u64, packed.len() as u64)))
}

pub fn run(opts: &Options, data: &Path, log: &mut impl Write) -> io::Result<()> {
    let build = data.join("build").join("v0");
    let all = sequences(&build)?;
    let (mut done, mut letters, mut bytes) = (0, 0u64, 0u64);
    jobs::parallel(
        all,
        opts.jobs,
        |seq| pack_one(seq, opts.force),
        |seq, ran| {
            if let Some((n, b)) = ran.map_err(|e| io::Error::new(e.kind(), format!("{}: {e}", seq.display())))? {
                let name = seq.strip_prefix(&build).unwrap_or(&seq).display().to_string();
                writeln!(log, "{}    {name}: {} letters in {} bytes", clock(), thousands(n), thousands(b))?;
                (done, letters, bytes) = (done + 1, letters + n, bytes + b);
            }
            Ok(())
        },
    )?;
    writeln!(log, "{} == {done} files packed: {} letters in {} bytes", clock(), thousands(letters), thousands(bytes))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn packs_four_letters_a_byte_and_lists_the_rest() {
        let f = pack(b"ACGTNNNRAC").unwrap();
        assert_eq!(&f[..8], MAGIC);
        assert_eq!(f[8..16], [10, 0, 0, 0, 2, 0, 0, 0]);
        assert_eq!(f[16..25], [4, 0, 0, 0, 3, 0, 0, 0, b'N']);
        assert_eq!(f[25..34], [7, 0, 0, 0, 1, 0, 0, 0, b'R']);
        assert_eq!(f[34..], [0b00_01_10_11, 0, 0b00_01_00_00], "ACGT, NNNR as zeros, AC and two of padding");
        assert_eq!(unpack(&f).unwrap(), b"ACGTNNNRAC");
    }

    #[test]
    fn any_bytes_round_trip() {
        let mut x = 7u32;
        let mut letters: Vec<u8> = (0..10_001)
            .map(|_| {
                x = x.wrapping_mul(1_103_515_245).wrapping_add(12_345);
                b"ACGTACGTACGTACGTNNRy\0"[(x >> 16) as usize % 21]
            })
            .collect();
        letters.extend([b'N'; 300]);
        for len in [0, 1, 2, 3, 4, 5, 8, 9, letters.len()] {
            assert_eq!(unpack(&pack(&letters[..len]).unwrap()).unwrap(), &letters[..len], "{len} letters");
        }
    }

    #[test]
    fn damaged_files_are_refused() {
        let f = pack(b"ACGTNNA").unwrap();
        assert!(unpack(b"EVOSEQ1\0").is_err(), "another magic");
        assert!(unpack(&f[..12]).is_err(), "short header");
        assert!(unpack(&f[..f.len() - 1]).is_err(), "short body");
        let mut g = f.clone();
        g[16] = 6; // the stretch starts at 6 and runs 2: past the end
        assert!(unpack(&g).is_err());
        let two = pack(b"NARA").unwrap();
        let mut swapped = two.clone();
        swapped[16..25].copy_from_slice(&two[25..34]);
        swapped[25..34].copy_from_slice(&two[16..25]);
        assert!(unpack(&swapped).is_err(), "stretches out of order");
    }

    #[test]
    fn builds_every_organism_once_and_again_when_asked() {
        let d = std::env::temp_dir().join(format!("evo-letters-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        let build = d.join("build/v0");
        for (org, chrom, letters) in [("human", "1", &b"NNNNACGTACGTRACG"[..]), ("human", "MT", b"GATTACA"), ("yeast", "I", b"")] {
            fs::create_dir_all(build.join(org).join("seq")).unwrap();
            fs::write(build.join(org).join("seq").join(format!("{chrom}.seq")), letters).unwrap();
        }
        fs::create_dir_all(build.join("archaic")).unwrap(); // a folder with no seq/ is passed over
        let long = vec![b'N'; 1 << 18]; // packs to 64 KiB of zeros, written as a hole
        fs::write(build.join("yeast/seq/II.seq"), &long).unwrap();

        let mut log = Vec::new();
        run(&Options::default(), &d, &mut log).unwrap();
        let log = String::from_utf8(log).unwrap();
        assert!(log.contains("human/seq/1.seq: 16 letters in 38 bytes"), "{log}");
        assert!(log.contains("4 files packed"), "{log}");
        assert_eq!(unpack(&fs::read(build.join("human/seq/MT.seq2")).unwrap()).unwrap(), b"GATTACA");
        assert_eq!(unpack(&fs::read(build.join("yeast/seq/II.seq2")).unwrap()).unwrap(), long);
        assert!(!build.join("yeast/seq/II.seq2.part").exists());

        let mut again = Vec::new();
        run(&Options::default(), &d, &mut again).unwrap();
        assert!(String::from_utf8(again).unwrap().contains("0 files packed"), "up to date: kept");
        let mut forced = Vec::new();
        run(&Options { force: true, jobs: 1 }, &d, &mut forced).unwrap();
        assert!(String::from_utf8(forced).unwrap().contains("4 files packed"));

        assert!(run(&Options::default(), &d.join("nowhere"), &mut Vec::new()).is_err());

        let seq = build.join("human/seq");
        assert_eq!(read(&seq, "MT").unwrap(), b"GATTACA", "from the .seq2");
        fs::write(seq.join("MT.seq"), b"CAT").unwrap(); // newer than its .seq2
        assert_eq!(read(&seq, "MT").unwrap(), b"CAT", "the .seq2 is out of date: the .seq");
        fs::remove_file(seq.join("MT.seq")).unwrap();
        assert_eq!(read(&seq, "MT").unwrap(), b"GATTACA", "only the .seq2");
        fs::write(seq.join("bad.seq2"), b"not packed").unwrap();
        assert!(read(&seq, "bad").unwrap_err().to_string().contains("bad.seq2"));
        assert!(read(&seq, "none").is_err());
        fs::remove_dir_all(&d).unwrap();
    }
}
