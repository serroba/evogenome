//! Writes Zarr v3 stores (https://zarr-specs.readthedocs.io/en/latest/v3/core/index.html).
//!
//! Each array is stored as one shard (`sharding_indexed` codec) holding the whole array, split into
//! small inner chunks that are gzip-compressed one by one. The shard index is at the *start* of the
//! file, so a browser can read it with an ordinary byte-range request and then fetch only the inner
//! chunks it needs. Inner chunks that hold nothing but the fill value are left out, as the spec allows.

use crate::gzip::gzip;
use std::fs;
use std::io;
use std::path::Path;

/// Escapes a string for JSON.
pub fn js(s: &str) -> String {
    let mut o = String::with_capacity(s.len() + 2);
    o.push('"');
    for c in s.chars() {
        match c {
            '"' => o.push_str("\\\""),
            '\\' => o.push_str("\\\\"),
            '\n' => o.push_str("\\n"),
            c if (c as u32) < 0x20 => o.push_str(&format!("\\u{:04x}", c as u32)),
            c => o.push(c),
        }
    }
    o.push('"');
    o
}

fn list<T: std::fmt::Display>(v: &[T]) -> String {
    v.iter().map(|x| x.to_string()).collect::<Vec<_>>().join(",")
}

/// A group node; `attributes` is a JSON object (or "{}").
pub fn write_group(dir: &Path, attributes: &str) -> io::Result<()> {
    fs::create_dir_all(dir)?;
    fs::write(dir.join("zarr.json"), format!("{{\"zarr_format\":3,\"node_type\":\"group\",\"attributes\":{attributes}}}\n"))
}

/// A uint32 array in C order. `inner` is the inner chunk shape; the single shard covers the whole
/// array, rounded up to whole inner chunks. Returns the number of bytes written for the shard.
pub fn write_u32_array(dir: &Path, shape: &[u64], inner: &[u64], dims: &[&str], attributes: &str, data: &[u32]) -> io::Result<u64> {
    assert_eq!(shape.len(), inner.len());
    assert_eq!(data.len() as u64, shape.iter().product::<u64>());
    let grid: Vec<u64> = shape.iter().zip(inner).map(|(s, c)| s.div_ceil(*c).max(1)).collect();
    let shard: Vec<u64> = grid.iter().zip(inner).map(|(g, c)| g * c).collect();
    let n_chunks: u64 = grid.iter().product();

    // Encode each inner chunk (C order over the chunk grid), padding past the array edge with the fill value 0.
    let mut blobs: Vec<Option<Vec<u8>>> = Vec::with_capacity(n_chunks as usize);
    let mut at = vec![0u64; shape.len()];
    for _ in 0..n_chunks {
        let mut bytes = Vec::with_capacity((inner.iter().product::<u64>() * 4) as usize);
        let mut any = false;
        for_each_index(inner, |local| {
            let mut flat = 0u64;
            let mut inside = true;
            for d in 0..shape.len() {
                let g = at[d] * inner[d] + local[d];
                inside &= g < shape[d];
                flat = flat * shape[d] + g.min(shape[d] - 1);
            }
            let v = if inside { data[flat as usize] } else { 0 };
            any |= v != 0;
            bytes.extend(v.to_le_bytes());
        });
        blobs.push(any.then(|| gzip(&bytes)));
        // next chunk coordinate, C order
        for d in (0..shape.len()).rev() {
            at[d] += 1;
            if at[d] < grid[d] {
                break;
            }
            at[d] = 0;
        }
    }

    let index_len = n_chunks * 16;
    let mut index = Vec::with_capacity(index_len as usize);
    let mut body = Vec::new();
    for blob in &blobs {
        match blob {
            Some(b) => {
                index.extend((index_len + body.len() as u64).to_le_bytes());
                index.extend((b.len() as u64).to_le_bytes());
                body.extend_from_slice(b);
            }
            None => {
                index.extend(u64::MAX.to_le_bytes());
                index.extend(u64::MAX.to_le_bytes());
            }
        }
    }

    let meta = format!(
        concat!(
            "{{\"zarr_format\":3,\"node_type\":\"array\",\"shape\":[{shape}],\"data_type\":\"uint32\",",
            "\"chunk_grid\":{{\"name\":\"regular\",\"configuration\":{{\"chunk_shape\":[{shard}]}}}},",
            "\"chunk_key_encoding\":{{\"name\":\"default\",\"configuration\":{{\"separator\":\"/\"}}}},",
            "\"fill_value\":0,",
            "\"codecs\":[{{\"name\":\"sharding_indexed\",\"configuration\":{{\"chunk_shape\":[{inner}],",
            "\"codecs\":[{{\"name\":\"bytes\",\"configuration\":{{\"endian\":\"little\"}}}},{{\"name\":\"gzip\",\"configuration\":{{\"level\":6}}}}],",
            "\"index_codecs\":[{{\"name\":\"bytes\",\"configuration\":{{\"endian\":\"little\"}}}}],",
            "\"index_location\":\"start\"}}}}],",
            "\"dimension_names\":[{dims}],\"attributes\":{attributes}}}\n"
        ),
        shape = list(shape),
        shard = list(&shard),
        inner = list(inner),
        dims = dims.iter().map(|d| js(d)).collect::<Vec<_>>().join(","),
        attributes = attributes,
    );
    fs::create_dir_all(dir)?;
    fs::write(dir.join("zarr.json"), meta)?;
    let key = dir.join("c").join(vec!["0"; shape.len()].join("/"));
    fs::create_dir_all(key.parent().expect("chunk key has a parent"))?;
    let mut file = index;
    file.extend(body);
    fs::write(&key, &file)?;
    Ok(file.len() as u64)
}

/// Calls f with every index of a box of the given shape, in C order.
fn for_each_index(shape: &[u64], mut f: impl FnMut(&[u64])) {
    let mut i = vec![0u64; shape.len()];
    if shape.contains(&0) {
        return;
    }
    loop {
        f(&i);
        let mut d = shape.len();
        loop {
            if d == 0 {
                return;
            }
            d -= 1;
            i[d] += 1;
            if i[d] < shape[d] {
                break;
            }
            i[d] = 0;
        }
    }
}

/// Test helper: reads back a whole array written by `write_u32_array`, decoding chunks with the system gzip.
/// Returns (shape, values in C order). Only understands the layout this module writes.
#[cfg(test)]
pub(crate) fn read_u32_array(dir: &Path) -> (Vec<u64>, Vec<u32>) {
    let meta = fs::read_to_string(dir.join("zarr.json")).unwrap();
    let list = |key: &str| -> Vec<u64> {
        let i = meta.find(key).unwrap_or_else(|| panic!("{key} not in metadata")) + key.len();
        let j = i + meta[i..].find(']').unwrap();
        meta[i..j].split(',').map(|v| v.trim().parse().unwrap()).collect()
    };
    let shape = list("\"shape\":[");
    // the first chunk_shape is the shard (the whole array), the second the inner chunk
    let k = meta.find("\"codecs\":[").unwrap();
    let inner = {
        let key = "\"chunk_shape\":[";
        let i = k + meta[k..].find(key).unwrap() + key.len();
        let j = i + meta[i..].find(']').unwrap();
        meta[i..j].split(',').map(|v| v.trim().parse::<u64>().unwrap()).collect::<Vec<_>>()
    };
    let fill = 0u32;
    let grid: Vec<u64> = shape.iter().zip(&inner).map(|(s, c)| s.div_ceil(*c)).collect();
    let n: u64 = shape.iter().product();
    let mut out = vec![fill; n as usize];
    let file = fs::read(dir.join("c").join(vec!["0"; shape.len()].join("/"))).unwrap();
    let chunks: u64 = grid.iter().product();
    for k in 0..chunks {
        let r = |o: usize| u64::from_le_bytes(file[o..o + 8].try_into().unwrap());
        let (off, len) = (r(k as usize * 16), r(k as usize * 16 + 8));
        if off == u64::MAX {
            continue;
        }
        let mut child = std::process::Command::new("gzip")
            .arg("-dc")
            .stdin(std::process::Stdio::piped())
            .stdout(std::process::Stdio::piped())
            .spawn()
            .unwrap();
        {
            use std::io::Write;
            child.stdin.take().unwrap().write_all(&file[off as usize..(off + len) as usize]).unwrap();
        }
        let raw = child.wait_with_output().unwrap().stdout;
        let vals: Vec<u32> = raw.chunks(4).map(|b| u32::from_le_bytes(b.try_into().unwrap())).collect();
        // chunk coordinates, then every element of the chunk that falls inside the array
        let mut at = vec![0u64; grid.len()];
        let mut rest = k;
        for d in (0..grid.len()).rev() {
            at[d] = rest % grid[d];
            rest /= grid[d];
        }
        for (e, &v) in vals.iter().enumerate() {
            let (mut rest, mut flat, mut inside) = (e as u64, 0u64, true);
            let mut idx = vec![0u64; grid.len()];
            for d in (0..grid.len()).rev() {
                idx[d] = at[d] * inner[d] + rest % inner[d];
                rest /= inner[d];
            }
            for d in 0..grid.len() {
                inside &= idx[d] < shape[d];
                flat = flat * shape[d] + idx[d];
            }
            if inside {
                out[flat as usize] = v;
            }
        }
    }
    (shape, out)
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Reads back a shard written above, chunk by chunk, with the system gzip as decoder.
    #[test]
    fn shard_round_trip() {
        let dir = std::env::temp_dir().join(format!("evo-zarr-test-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        let shape = [2u64, 10, 3];
        let inner = [1u64, 4, 3];
        // individual 1 is all zeros: its chunks should be left out
        let data: Vec<u32> = (0..60).map(|i| if i < 30 { i + 1 } else { 0 }).collect();
        write_u32_array(&dir, &shape, &inner, &["individual", "window", "field"], "{}", &data).unwrap();
        let file = fs::read(dir.join("c/0/0/0")).unwrap();
        let meta = fs::read_to_string(dir.join("zarr.json")).unwrap();
        assert!(meta.contains("\"chunk_shape\":[2,12,3]"));
        let n = 2 * 3; // grid 2 x 3 x 1
        let entry = |k: usize| {
            let r = |o: usize| u64::from_le_bytes(file[o..o + 8].try_into().unwrap());
            (r(k * 16), r(k * 16 + 8))
        };
        for k in 3..n {
            assert_eq!(entry(k), (u64::MAX, u64::MAX), "chunk {k} should be empty");
        }
        // chunk 1 of individual 0 holds windows 4..8
        let (off, len) = entry(1);
        let gz = &file[off as usize..(off + len) as usize];
        let mut child = std::process::Command::new("gzip")
            .arg("-dc")
            .stdin(std::process::Stdio::piped())
            .stdout(std::process::Stdio::piped())
            .spawn()
            .unwrap();
        use std::io::Write;
        child.stdin.take().unwrap().write_all(gz).unwrap();
        let raw = child.wait_with_output().unwrap().stdout;
        let vals: Vec<u32> = raw.chunks(4).map(|b| u32::from_le_bytes(b.try_into().unwrap())).collect();
        assert_eq!(vals, (13..=24).collect::<Vec<u32>>());
        // the last chunk of individual 0 runs past the array edge: windows 10 and 11 are fill
        let (off, len) = entry(2);
        assert!(len > 0 && off > 0);
        fs::remove_dir_all(&dir).unwrap();
    }
}
