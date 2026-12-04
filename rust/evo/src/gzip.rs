//! A small gzip writer (RFC 1952 around RFC 1951 deflate), written from the specs.
//!
//! One deflate block with the fixed Huffman codes, and LZ77 matching through a hash chain.
//! It compresses less than zlib's dynamic-Huffman blocks, but the output is standard gzip that every
//! browser can unpack with `DecompressionStream("gzip")`, with no library on either side.

const WINDOW: usize = 32 * 1024;
const MIN_MATCH: usize = 3;
const MAX_MATCH: usize = 258;
const HASH_BITS: u32 = 15;
const MAX_CHAIN: usize = 64;

const LEN_BASE: [u16; 29] =
    [3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131, 163, 195, 227, 258];
const LEN_EXTRA: [u8; 29] = [0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0];
const DIST_BASE: [u16; 30] = [
    1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049, 3073, 4097, 6145, 8193, 12289, 16385,
    24577,
];
const DIST_EXTRA: [u8; 30] = [0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13];

/// CRC-32 (the gzip/zip polynomial), table driven.
pub fn crc32(data: &[u8]) -> u32 {
    static TABLE: std::sync::OnceLock<[u32; 256]> = std::sync::OnceLock::new();
    let table = TABLE.get_or_init(|| {
        let mut t = [0u32; 256];
        for (i, slot) in t.iter_mut().enumerate() {
            let mut c = i as u32;
            for _ in 0..8 {
                c = if c & 1 != 0 { 0xEDB8_8320 ^ (c >> 1) } else { c >> 1 };
            }
            *slot = c;
        }
        t
    });
    !data.iter().fold(!0u32, |c, &b| table[((c ^ b as u32) & 0xff) as usize] ^ (c >> 8))
}

/// Writes bits least-significant first, as deflate requires.
struct Bits {
    out: Vec<u8>,
    acc: u64,
    n: u32,
}

impl Bits {
    fn put(&mut self, value: u32, count: u32) {
        self.acc |= (value as u64) << self.n;
        self.n += count;
        while self.n >= 8 {
            self.out.push(self.acc as u8);
            self.acc >>= 8;
            self.n -= 8;
        }
    }
    /// Huffman codes are defined most-significant bit first, so they go in reversed.
    fn code(&mut self, code: u32, len: u32) {
        self.put(code.reverse_bits() >> (32 - len), len);
    }
    fn finish(mut self) -> Vec<u8> {
        if self.n > 0 {
            self.out.push(self.acc as u8);
        }
        self.out
    }
}

/// The fixed literal/length code (RFC 1951, 3.2.6).
fn put_litlen(b: &mut Bits, sym: u32) {
    match sym {
        0..=143 => b.code(0x30 + sym, 8),
        144..=255 => b.code(0x190 + sym - 144, 9),
        256..=279 => b.code(sym - 256, 7),
        _ => b.code(0xC0 + sym - 280, 8),
    }
}

fn put_match(b: &mut Bits, len: usize, dist: usize) {
    let li = LEN_BASE.iter().rposition(|&x| x as usize <= len).expect("len >= 3");
    put_litlen(b, 257 + li as u32);
    b.put((len - LEN_BASE[li] as usize) as u32, LEN_EXTRA[li] as u32);
    let di = DIST_BASE.iter().rposition(|&x| x as usize <= dist).expect("dist >= 1");
    b.code(di as u32, 5);
    b.put((dist - DIST_BASE[di] as usize) as u32, DIST_EXTRA[di] as u32);
}

fn hash3(d: &[u8], i: usize) -> usize {
    let v = (d[i] as u32) | (d[i + 1] as u32) << 8 | (d[i + 2] as u32) << 16;
    (v.wrapping_mul(0x9E37_79B1) >> (32 - HASH_BITS)) as usize
}

/// Raw deflate: one final block, fixed Huffman codes.
pub fn deflate(data: &[u8]) -> Vec<u8> {
    let mut b = Bits { out: Vec::with_capacity(data.len() / 2 + 16), acc: 0, n: 0 };
    b.put(1, 1); // BFINAL
    b.put(1, 2); // BTYPE = 01, fixed Huffman
    let mut head = vec![usize::MAX; 1 << HASH_BITS];
    let mut prev = vec![usize::MAX; WINDOW];
    let insert = |head: &mut Vec<usize>, prev: &mut Vec<usize>, i: usize| {
        if i + MIN_MATCH <= data.len() {
            let h = hash3(data, i);
            prev[i % WINDOW] = head[h];
            head[h] = i;
        }
    };
    let mut i = 0;
    while i < data.len() {
        let (mut best_len, mut best_dist) = (0, 0);
        if i + MIN_MATCH <= data.len() {
            let mut cand = head[hash3(data, i)];
            let max = (data.len() - i).min(MAX_MATCH);
            let mut chain = 0;
            while cand != usize::MAX && i - cand <= WINDOW && chain < MAX_CHAIN {
                let l = data[cand..].iter().zip(&data[i..i + max]).take_while(|(x, y)| x == y).count();
                if l > best_len {
                    (best_len, best_dist) = (l, i - cand);
                    if l == max {
                        break;
                    }
                }
                let next = prev[cand % WINDOW];
                if next == usize::MAX || next >= cand {
                    break; // the slot was overwritten by a newer position
                }
                cand = next;
                chain += 1;
            }
        }
        if best_len >= MIN_MATCH {
            put_match(&mut b, best_len, best_dist);
            for j in i..i + best_len {
                insert(&mut head, &mut prev, j);
            }
            i += best_len;
        } else {
            put_litlen(&mut b, data[i] as u32);
            insert(&mut head, &mut prev, i);
            i += 1;
        }
    }
    put_litlen(&mut b, 256); // end of block
    b.finish()
}

/// A complete gzip member.
pub fn gzip(data: &[u8]) -> Vec<u8> {
    let mut out = vec![0x1f, 0x8b, 8, 0, 0, 0, 0, 0, 0, 0xff]; // no name, no time, OS unknown
    out.extend(deflate(data));
    out.extend(crc32(data).to_le_bytes());
    out.extend((data.len() as u32).to_le_bytes());
    out
}

/// Reads bits least-significant first.
struct BitReader<'a> {
    data: &'a [u8],
    pos: usize,
    acc: u64,
    n: u32,
}

impl BitReader<'_> {
    fn need(&mut self, count: u32) -> Result<(), String> {
        while self.n < count {
            let &b = self.data.get(self.pos).ok_or("deflate stream ends early")?;
            self.acc |= (b as u64) << self.n;
            self.pos += 1;
            self.n += 8;
        }
        Ok(())
    }
    fn bits(&mut self, count: u32) -> Result<u32, String> {
        if count == 0 {
            return Ok(0);
        }
        self.need(count)?;
        let v = (self.acc & ((1u64 << count) - 1)) as u32;
        self.acc >>= count;
        self.n -= count;
        Ok(v)
    }
    /// Drops the bits left in the current byte.
    fn align(&mut self) {
        let drop = self.n % 8;
        self.acc >>= drop;
        self.n -= drop;
    }
    /// The bytes read so far, not counting whole bytes still held.
    fn consumed(&self) -> usize {
        self.pos - (self.n / 8) as usize
    }
}

/// A canonical Huffman code, decoded a bit at a time (RFC 1951, 3.2.2).
struct Huffman {
    counts: [u16; 16],
    symbols: Vec<u16>,
}

impl Huffman {
    fn new(lengths: &[u8]) -> Result<Huffman, String> {
        let mut counts = [0u16; 16];
        for &l in lengths {
            counts[l as usize] += 1;
        }
        counts[0] = 0;
        let mut left = 1i32;
        for &c in &counts[1..] {
            left = left * 2 - c as i32;
            if left < 0 {
                return Err("over-subscribed Huffman code".into());
            }
        }
        let mut offs = [0u16; 16];
        for i in 1..15 {
            offs[i + 1] = offs[i] + counts[i];
        }
        let mut symbols = vec![0u16; lengths.len()];
        for (s, &l) in lengths.iter().enumerate() {
            if l != 0 {
                symbols[offs[l as usize] as usize] = s as u16;
                offs[l as usize] += 1;
            }
        }
        Ok(Huffman { counts, symbols })
    }
    fn decode(&self, r: &mut BitReader) -> Result<u16, String> {
        let (mut code, mut first, mut index) = (0i32, 0i32, 0i32);
        for len in 1..16 {
            code |= r.bits(1)? as i32;
            let count = self.counts[len] as i32;
            if code - count < first {
                return Ok(self.symbols[(index + code - first) as usize]);
            }
            index += count;
            first = (first + count) << 1;
            code <<= 1;
        }
        Err("invalid Huffman code".into())
    }
}

/// Raw deflate, unpacked: the data, and how many input bytes the stream took.
pub fn inflate(data: &[u8]) -> Result<(Vec<u8>, usize), String> {
    let mut r = BitReader { data, pos: 0, acc: 0, n: 0 };
    let mut out = Vec::new();
    loop {
        let last = r.bits(1)? == 1;
        match r.bits(2)? {
            0 => {
                r.align();
                let len = r.bits(16)?;
                let nlen = r.bits(16)?;
                if len != !nlen & 0xffff {
                    return Err("stored block length check failed".into());
                }
                for _ in 0..len {
                    out.push(r.bits(8)? as u8);
                }
            }
            1 => {
                let mut l = [8u8; 288];
                l[144..256].fill(9);
                l[256..280].fill(7);
                codes(&mut r, &mut out, &Huffman::new(&l)?, &Huffman::new(&[5; 30])?)?;
            }
            2 => {
                let nlen = r.bits(5)? as usize + 257;
                let ndist = r.bits(5)? as usize + 1;
                let ncode = r.bits(4)? as usize + 4;
                const ORDER: [usize; 19] = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
                let mut cl = [0u8; 19];
                for &o in &ORDER[..ncode] {
                    cl[o] = r.bits(3)? as u8;
                }
                let clh = Huffman::new(&cl)?;
                let mut lengths = Vec::with_capacity(nlen + ndist);
                while lengths.len() < nlen + ndist {
                    let sym = clh.decode(&mut r)?;
                    let (value, times) = match sym {
                        0..=15 => (sym as u8, 1),
                        16 => (*lengths.last().ok_or("repeat with no length before it")?, 3 + r.bits(2)?),
                        17 => (0, 3 + r.bits(3)?),
                        _ => (0, 11 + r.bits(7)?),
                    };
                    lengths.extend(std::iter::repeat_n(value, times as usize));
                }
                if lengths.len() > nlen + ndist {
                    return Err("code lengths run past their count".into());
                }
                codes(&mut r, &mut out, &Huffman::new(&lengths[..nlen])?, &Huffman::new(&lengths[nlen..])?)?;
            }
            _ => return Err("invalid deflate block type".into()),
        }
        if last {
            break;
        }
    }
    r.align();
    Ok((out, r.consumed()))
}

fn codes(r: &mut BitReader, out: &mut Vec<u8>, lit: &Huffman, dist: &Huffman) -> Result<(), String> {
    loop {
        let sym = lit.decode(r)? as usize;
        match sym {
            0..=255 => out.push(sym as u8),
            256 => return Ok(()),
            257..=285 => {
                let i = sym - 257;
                let len = LEN_BASE[i] as usize + r.bits(LEN_EXTRA[i] as u32)? as usize;
                let d = dist.decode(r)? as usize;
                if d >= 30 {
                    return Err("invalid distance code".into());
                }
                let back = DIST_BASE[d] as usize + r.bits(DIST_EXTRA[d] as u32)? as usize;
                if back > out.len() {
                    return Err("distance reaches before the start".into());
                }
                let from = out.len() - back;
                for k in 0..len {
                    out.push(out[from + k]);
                }
            }
            _ => return Err("invalid length code".into()),
        }
    }
}

/// Unpacks one gzip member at the start of `data`: its contents, and how many bytes it took.
/// Checks the CRC and length, so a damaged file is an error rather than wrong data.
pub fn gunzip_member(data: &[u8]) -> Result<(Vec<u8>, usize), String> {
    if data.len() < 18 || data[0] != 0x1f || data[1] != 0x8b || data[2] != 8 {
        return Err("not a gzip member".into());
    }
    let flags = data[3];
    let mut i = 10;
    let short = || "gzip header ends early".to_string();
    if flags & 4 != 0 {
        let xlen = u16::from_le_bytes(data.get(i..i + 2).ok_or_else(short)?.try_into().unwrap()) as usize;
        i += 2 + xlen;
    }
    for bit in [8, 16] {
        if flags & bit != 0 {
            i += data.get(i..).ok_or_else(short)?.iter().position(|&b| b == 0).ok_or_else(short)? + 1;
        }
    }
    if flags & 2 != 0 {
        i += 2;
    }
    let (out, used) = inflate(data.get(i..).ok_or_else(short)?)?;
    i += used;
    let tail = data.get(i..i + 8).ok_or("gzip member has no trailer")?;
    if u32::from_le_bytes(tail[..4].try_into().unwrap()) != crc32(&out)
        || u32::from_le_bytes(tail[4..].try_into().unwrap()) != out.len() as u32
    {
        return Err("gzip check failed: the file is damaged".into());
    }
    Ok((out, i + 8))
}

/// Unpacks a whole gzip file, member after member (BGZF files are many members end to end).
pub fn gunzip(mut data: &[u8]) -> Result<Vec<u8>, String> {
    let mut out = Vec::new();
    while !data.is_empty() {
        let (part, used) = gunzip_member(data)?;
        out.extend(part);
        data = &data[used..];
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use std::process::{Command, Stdio};

    /// Round trip through the system gzip, an independent decoder.
    fn system_gunzip(gz: &[u8]) -> Vec<u8> {
        let mut child = Command::new("gzip").arg("-dc").stdin(Stdio::piped()).stdout(Stdio::piped()).spawn().unwrap();
        child.stdin.take().unwrap().write_all(gz).unwrap();
        let out = child.wait_with_output().unwrap();
        assert!(out.status.success(), "gzip rejected our stream");
        out.stdout
    }

    #[test]
    fn crc_known_value() {
        assert_eq!(crc32(b"123456789"), 0xCBF4_3926);
        assert_eq!(crc32(b""), 0);
    }

    #[test]
    fn round_trips() {
        let mut counts = Vec::new();
        for i in 0u32..50_000 {
            counts.extend((if i % 7 == 0 { i % 300 } else { 0 }).to_le_bytes());
        }
        let mut noise = Vec::new();
        let mut x = 12345u32;
        for _ in 0..20_000 {
            x ^= x << 13;
            x ^= x >> 17;
            x ^= x << 5;
            noise.push(x as u8);
        }
        let cases: Vec<Vec<u8>> = vec![
            vec![],
            b"a".to_vec(),
            b"abcabcabcabcabcabcabcabcabcabc".to_vec(),
            vec![0; 100_000],
            counts.clone(),
            noise,
            [b"GATTACA".repeat(5000), (0..=255u8).collect()].concat(),
        ];
        for data in cases {
            let gz = gzip(&data);
            assert_eq!(system_gunzip(&gz), data, "length {}", data.len());
        }
        assert!(gzip(&counts).len() < counts.len() / 5, "repetitive counts should shrink well");
    }

    fn system_gzip(data: &[u8], level: &str) -> Vec<u8> {
        let mut child = Command::new("gzip").args(["-c", level]).stdin(Stdio::piped()).stdout(Stdio::piped()).spawn().unwrap();
        let mut stdin = child.stdin.take().unwrap();
        let data2 = data.to_vec();
        let writer = std::thread::spawn(move || stdin.write_all(&data2).unwrap());
        let out = child.wait_with_output().unwrap();
        writer.join().unwrap();
        out.stdout
    }

    #[test]
    fn inflates_what_others_write() {
        let mut noise = Vec::new();
        let mut x = 99u32;
        for _ in 0..200_000 {
            x ^= x << 13;
            x ^= x >> 17;
            x ^= x << 5;
            noise.push(b"ACGT"[(x % 4) as usize]);
        }
        let random: Vec<u8> = noise.iter().enumerate().map(|(i, &b)| b ^ (i as u8).wrapping_mul(31)).collect();
        for data in [vec![], b"x".to_vec(), noise, random, b"GATTACA".repeat(40_000)] {
            for level in ["-1", "-6", "-9"] {
                let gz = system_gzip(&data, level); // dynamic and stored blocks, from zlib
                assert_eq!(gunzip(&gz).unwrap(), data, "level {level}, length {}", data.len());
            }
            assert_eq!(gunzip(&gzip(&data)).unwrap(), data, "our own fixed-code blocks");
        }
    }

    #[test]
    fn members_end_to_end_and_damage() {
        let both = [gzip(b"hello "), gzip(b"world")].concat();
        assert_eq!(gunzip(&both).unwrap(), b"hello world");
        let mut bad = gzip(b"hello");
        let n = bad.len();
        bad[n - 5] ^= 1;
        assert!(gunzip(&bad).unwrap_err().contains("damaged"));
        assert!(gunzip(b"plain text, not gzip").is_err());
        assert!(gunzip(&gzip(b"hello")[..12]).is_err());
    }
}
