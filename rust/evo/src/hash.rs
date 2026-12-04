//! MD5 (RFC 1321) and SHA-256 (FIPS 180-4), written from the specs, for provenance: MD5 is what the download
//! manifests record (providers publish it), SHA-256 identifies code. Checked against the specs' own test vectors.

use std::fs;
use std::io::{self, Read};
use std::path::Path;
use std::sync::OnceLock;

/// The compression function of a 64-byte-block hash.
trait Block {
    fn block(&mut self, b: &[u8; 64]);
    fn digest(&self) -> Vec<u8>;
    /// Whether the message length is appended big-endian (SHA-256) or little-endian (MD5).
    const BIG_ENDIAN: bool;
}

struct Hasher<B: Block> {
    state: B,
    buf: [u8; 64],
    n: usize,
    len: u64,
}

impl<B: Block> Hasher<B> {
    fn new(state: B) -> Self {
        Hasher { state, buf: [0; 64], n: 0, len: 0 }
    }

    fn update(&mut self, mut data: &[u8]) {
        self.len = self.len.wrapping_add(data.len() as u64);
        if self.n > 0 {
            let k = (64 - self.n).min(data.len());
            self.buf[self.n..self.n + k].copy_from_slice(&data[..k]);
            self.n += k;
            data = &data[k..];
            if self.n < 64 {
                return;
            }
            let b = self.buf;
            self.state.block(&b);
            self.n = 0;
        }
        let mut blocks = data.chunks_exact(64);
        for b in &mut blocks {
            self.state.block(b.try_into().expect("64 bytes"));
        }
        let rest = blocks.remainder();
        self.buf[..rest.len()].copy_from_slice(rest);
        self.n = rest.len();
    }

    fn finish(mut self) -> String {
        let bits = self.len.wrapping_mul(8);
        let used = (self.len % 64) as usize;
        let mut pad = vec![0u8; if used < 56 { 56 - used } else { 120 - used }];
        pad[0] = 0x80;
        pad.extend(if B::BIG_ENDIAN { bits.to_be_bytes() } else { bits.to_le_bytes() });
        self.update(&pad);
        debug_assert_eq!(self.n, 0);
        self.state.digest().iter().map(|b| format!("{b:02x}")).collect()
    }
}

struct Md5State([u32; 4]);

fn md5_tables() -> &'static ([u32; 64], [u32; 64]) {
    static T: OnceLock<([u32; 64], [u32; 64])> = OnceLock::new();
    T.get_or_init(|| {
        let (mut k, mut s) = ([0u32; 64], [0u32; 64]);
        const SHIFTS: [[u32; 4]; 4] = [[7, 12, 17, 22], [5, 9, 14, 20], [4, 11, 16, 23], [6, 10, 15, 21]];
        for i in 0..64 {
            k[i] = (((i + 1) as f64).sin().abs() * 4_294_967_296.0) as u32; // RFC 1321, 3.4
            s[i] = SHIFTS[i / 16][i % 4];
        }
        (k, s)
    })
}

impl Block for Md5State {
    const BIG_ENDIAN: bool = false;

    fn block(&mut self, b: &[u8; 64]) {
        let (k, s) = md5_tables();
        let m: Vec<u32> = b.chunks_exact(4).map(|w| u32::from_le_bytes(w.try_into().expect("4 bytes"))).collect();
        let [mut a, mut bb, mut c, mut d] = self.0;
        for i in 0..64 {
            let (f, g) = match i / 16 {
                0 => ((bb & c) | (!bb & d), i),
                1 => ((d & bb) | (!d & c), (5 * i + 1) % 16),
                2 => (bb ^ c ^ d, (3 * i + 5) % 16),
                _ => (c ^ (bb | !d), (7 * i) % 16),
            };
            let f = f.wrapping_add(a).wrapping_add(k[i]).wrapping_add(m[g]);
            a = d;
            d = c;
            c = bb;
            bb = bb.wrapping_add(f.rotate_left(s[i]));
        }
        for (x, y) in self.0.iter_mut().zip([a, bb, c, d]) {
            *x = x.wrapping_add(y);
        }
    }

    fn digest(&self) -> Vec<u8> {
        self.0.iter().flat_map(|w| w.to_le_bytes()).collect()
    }
}

struct Sha256State([u32; 8]);

/// The first 32 bits of the fractional parts of the square roots (`root` 2) or cube roots (3) of the first primes.
fn fractions<const N: usize>(root: i32) -> [u32; N] {
    let mut out = [0u32; N];
    let mut primes = (2u32..).filter(|&n| (2..n).take_while(|d| d * d <= n).all(|d| n % d != 0));
    for slot in out.iter_mut() {
        let p = f64::from(primes.next().expect("endless"));
        let r = if root == 2 { p.sqrt() } else { p.cbrt() };
        *slot = ((r - r.floor()) * 4_294_967_296.0) as u32;
    }
    out
}

fn sha256_k() -> &'static [u32; 64] {
    static K: OnceLock<[u32; 64]> = OnceLock::new();
    K.get_or_init(|| fractions::<64>(3))
}

impl Block for Sha256State {
    const BIG_ENDIAN: bool = true;

    fn block(&mut self, b: &[u8; 64]) {
        let k = sha256_k();
        let mut w = [0u32; 64];
        for (i, c) in b.chunks_exact(4).enumerate() {
            w[i] = u32::from_be_bytes(c.try_into().expect("4 bytes"));
        }
        for i in 16..64 {
            let s0 = w[i - 15].rotate_right(7) ^ w[i - 15].rotate_right(18) ^ (w[i - 15] >> 3);
            let s1 = w[i - 2].rotate_right(17) ^ w[i - 2].rotate_right(19) ^ (w[i - 2] >> 10);
            w[i] = w[i - 16].wrapping_add(s0).wrapping_add(w[i - 7]).wrapping_add(s1);
        }
        let [mut a, mut bb, mut c, mut d, mut e, mut f, mut g, mut h] = self.0;
        for i in 0..64 {
            let s1 = e.rotate_right(6) ^ e.rotate_right(11) ^ e.rotate_right(25);
            let ch = (e & f) ^ (!e & g);
            let t1 = h.wrapping_add(s1).wrapping_add(ch).wrapping_add(k[i]).wrapping_add(w[i]);
            let s0 = a.rotate_right(2) ^ a.rotate_right(13) ^ a.rotate_right(22);
            let maj = (a & bb) ^ (a & c) ^ (bb & c);
            let t2 = s0.wrapping_add(maj);
            h = g;
            g = f;
            f = e;
            e = d.wrapping_add(t1);
            d = c;
            c = bb;
            bb = a;
            a = t1.wrapping_add(t2);
        }
        for (x, y) in self.0.iter_mut().zip([a, bb, c, d, e, f, g, h]) {
            *x = x.wrapping_add(y);
        }
    }

    fn digest(&self) -> Vec<u8> {
        self.0.iter().flat_map(|w| w.to_be_bytes()).collect()
    }
}

fn md5_hasher() -> Hasher<Md5State> {
    Hasher::new(Md5State([0x6745_2301, 0xefcd_ab89, 0x98ba_dcfe, 0x1032_5476]))
}

fn sha256_hasher() -> Hasher<Sha256State> {
    Hasher::new(Sha256State(fractions::<8>(2)))
}

fn of_file<B: Block>(mut h: Hasher<B>, path: &Path) -> io::Result<String> {
    let mut f = fs::File::open(path)?;
    let mut buf = vec![0u8; 1 << 20];
    loop {
        let n = f.read(&mut buf)?;
        if n == 0 {
            return Ok(h.finish());
        }
        h.update(&buf[..n]);
    }
}

/// The MD5 of a file, in hexadecimal.
pub fn md5_file(path: &Path) -> io::Result<String> {
    of_file(md5_hasher(), path)
}

/// The SHA-256 of a file, in hexadecimal.
pub fn sha256_file(path: &Path) -> io::Result<String> {
    of_file(sha256_hasher(), path)
}

#[cfg(test)]
mod tests {
    use super::*;

    fn md5(b: &[u8]) -> String {
        let mut h = md5_hasher();
        h.update(b);
        h.finish()
    }

    fn sha256(b: &[u8]) -> String {
        let mut h = sha256_hasher();
        h.update(b);
        h.finish()
    }

    #[test]
    fn md5_matches_the_rfc_test_suite() {
        // RFC 1321, appendix A.5
        for (input, want) in [
            ("", "d41d8cd98f00b204e9800998ecf8427e"),
            ("a", "0cc175b9c0f1b6a831c399e269772661"),
            ("abc", "900150983cd24fb0d6963f7d28e17f72"),
            ("message digest", "f96b697d7cb7938d525a2f31aaf161d0"),
            ("abcdefghijklmnopqrstuvwxyz", "c3fcd3d76192e4007dfb496cca67e13b"),
            ("ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789", "d174ab98d277d9f5a5611c2c9f419d9f"),
            ("12345678901234567890123456789012345678901234567890123456789012345678901234567890", "57edf4a22be3c955ac49da2e2107b67a"),
        ] {
            assert_eq!(md5(input.as_bytes()), want, "{input:?}");
        }
    }

    #[test]
    fn sha256_matches_the_fips_examples() {
        // FIPS 180-4 examples (NIST), and the empty message
        assert_eq!(sha256(b""), "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
        assert_eq!(sha256(b"abc"), "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
        assert_eq!(
            sha256(b"abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq"),
            "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1"
        );
        assert_eq!(sha256(&[b'a'; 1_000_000]), "cdc76e5c9914fb9281a1c7e284d73e67f1809a48a497200e046d39ccc7112cd0");
    }

    #[test]
    fn pieces_hash_like_the_whole_and_files_too() {
        let data: Vec<u8> = (0..1000u32).map(|i| (i * 7 % 251) as u8).collect();
        for cut in [1, 55, 56, 63, 64, 65, 128, 999] {
            let (mut m, mut s) = (md5_hasher(), sha256_hasher());
            for part in data.chunks(cut) {
                m.update(part);
                s.update(part);
            }
            assert_eq!(m.finish(), md5(&data), "md5 in pieces of {cut}");
            assert_eq!(s.finish(), sha256(&data), "sha256 in pieces of {cut}");
        }
        let f = std::env::temp_dir().join(format!("evo-hash-{}", std::process::id()));
        fs::write(&f, &data).unwrap();
        assert_eq!(md5_file(&f).unwrap(), md5(&data));
        assert_eq!(sha256_file(&f).unwrap(), sha256(&data));
        fs::remove_file(&f).unwrap();
        assert!(md5_file(Path::new("/nonexistent/evo")).is_err());
    }
}
