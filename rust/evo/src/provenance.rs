//! Where a built file came from: the exact input files and the exact code, recorded next to what was built
//! (the Rust side of pipeline/provenance.py, with the same shape, which web/src/schemas.ts checks):
//!
//!   {"built_utc": "...",
//!    "code": {"script": "evo build three", "sha256": "<of the evo binary>", "git": "<commit>" | null, "git_dirty": bool | null},
//!    "inputs": [{"file": "raw/...", "bytes": 123, "md5": "...", "source_url": "https://..." | null, "retrieved_utc": "..." | null}]}
//!
//! An input's MD5, source and retrieval time come from the manifest.tsv next to it (or in a folder above it, up
//! to the data folder), written by the download scripts and by `evo build calls`, so nothing large is read again.
//! When no manifest lists the file at its current size, the MD5 is computed here.

use std::collections::BTreeSet;
use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{SystemTime, UNIX_EPOCH};

use serde_json::{json, Value};

use crate::hash;

/// The repository evo was built from: two folders above `rust/target/release/evo`, if it is a checkout of ours.
fn root() -> Option<PathBuf> {
    let exe = std::env::current_exe().ok()?;
    let root = exe.parent()?.parent()?.parent()?.parent()?.to_path_buf();
    root.join("rust").join("Cargo.toml").exists().then_some(root)
}

fn git(root: &Path, args: &[&str]) -> Option<String> {
    let out = Command::new("git").arg("-C").arg(root).args(args).stderr(std::process::Stdio::null()).output().ok()?;
    out.status.success().then(|| String::from_utf8_lossy(&out.stdout).trim().to_string())
}

/// The time now, in UTC.
pub fn utc_now() -> String {
    utc_at(SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs()))
}

/// A time in seconds since 1970, as 2026-12-04T17:20:34Z.
fn utc_at(s: u64) -> String {
    let (days, rem) = (s / 86_400, s % 86_400);
    // civil date from days since 1970-01-01 (Howard Hinnant's algorithm)
    let z = days as i64 + 719_468;
    let era = z.div_euclid(146_097);
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = yoe + era * 400 + i64::from(m <= 2);
    format!("{y:04}-{m:02}-{d:02}T{:02}:{:02}:{:02}Z", rem / 3600, rem / 60 % 60, rem % 60)
}

fn code(program: &str) -> io::Result<Value> {
    let sha = hash::sha256_file(&std::env::current_exe()?)?;
    let root = root();
    let ours = root.as_ref().and_then(|r| {
        let top = git(r, &["rev-parse", "--show-toplevel"])?;
        (fs::canonicalize(top).ok()? == fs::canonicalize(r).ok()?).then_some(r)
    });
    let commit = ours.and_then(|r| git(r, &["rev-parse", "HEAD"]));
    let dirty = ours.filter(|_| commit.is_some()).and_then(|r| git(r, &["status", "--porcelain", "--", "rust"])).map(|s| !s.is_empty());
    Ok(json!({"script": program, "sha256": sha, "git": commit, "git_dirty": dirty}))
}

/// The last manifest.tsv row describing `path`, looking in its folder and the folders above it (up to `data`):
/// the row's columns by name.
fn manifest_row(path: &Path, data: &Path) -> Option<Vec<(String, String)>> {
    let mut dir = path.parent()?;
    loop {
        let m = dir.join("manifest.tsv");
        if let Ok(text) = fs::read_to_string(&m) {
            let rel = path.strip_prefix(dir).ok()?.to_string_lossy().replace('\\', "/");
            let mut lines = text.lines();
            let head: Vec<&str> = lines.next().unwrap_or_default().split('\t').collect();
            let col = head.iter().position(|&h| h == "file");
            let row = lines.map(|l| l.split('\t').collect::<Vec<_>>()).rfind(|f| col.and_then(|c| f.get(c)) == Some(&rel.as_str()));
            if let Some(f) = row {
                return Some(
                    head.iter().zip(f.iter().chain(std::iter::repeat(&""))).map(|(h, v)| (h.to_string(), v.to_string())).collect(),
                );
            }
        }
        if dir == data {
            return None;
        }
        dir = dir.parent()?;
    }
}

fn input(path: &Path, data: &Path) -> io::Result<Value> {
    let size = fs::metadata(path)?.len();
    let rel = path.strip_prefix(data).unwrap_or(path).to_string_lossy().replace('\\', "/");
    let row = manifest_row(path, data).unwrap_or_default();
    let get = |k: &str| row.iter().find(|(h, _)| h == k).map(|(_, v)| v.clone()).filter(|v| !v.is_empty());
    if get("bytes") == Some(size.to_string()) {
        if let Some(md5) = get("md5") {
            return Ok(
                json!({"file": rel, "bytes": size, "md5": md5, "source_url": get("source_url"), "retrieved_utc": get("retrieved_utc")}),
            );
        }
    }
    Ok(json!({"file": rel, "bytes": size, "md5": hash::md5_file(path)?, "source_url": null, "retrieved_utc": null}))
}

/// The provenance object for a file built by `program` (such as "evo build three") from `inputs` under `data`.
pub fn record(program: &str, inputs: &[PathBuf], data: &Path) -> io::Result<Value> {
    let unique: BTreeSet<&PathBuf> = inputs.iter().collect();
    let inputs = unique.into_iter().map(|p| input(p, data)).collect::<io::Result<Vec<_>>>()?;
    Ok(json!({"built_utc": utc_now(), "code": code(program)?, "inputs": inputs}))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn inputs_come_from_the_nearest_manifest_or_are_read() {
        let d = std::env::temp_dir().join(format!("evo-provenance-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(d.join("raw/src/sub")).unwrap();
        let (listed, stale, unlisted) = (d.join("raw/src/sub/a.gz"), d.join("raw/src/b.gz"), d.join("raw/c.txt"));
        fs::write(&listed, b"abc").unwrap();
        fs::write(&stale, b"abcd").unwrap();
        fs::write(&unlisted, b"").unwrap();
        fs::write(
            d.join("raw/src/manifest.tsv"),
            "file\tsource_url\tbytes\tmd5\tretrieved_utc\nsub/a.gz\thttps://old\t3\told\t2020\nsub/a.gz\thttps://x/a.gz\t3\tfeed\t2026-01-01T00:00:00Z\nb.gz\t\t3\tbeef\t\n",
        )
        .unwrap();
        // NCBI's manifests have the file in the second column
        fs::create_dir_all(d.join("raw/ncbi/asm")).unwrap();
        let ncbi = d.join("raw/ncbi/asm/asm_report.txt");
        fs::write(&ncbi, b"ab").unwrap();
        fs::write(
            d.join("raw/ncbi/asm/manifest.tsv"),
            "assembly\tfile\tsource_url\tbytes\tmd5\tretrieved_utc\nGCF_1\tasm_report.txt\thttps://n/r\t2\tcafe\t2026-12-02T10:35:50Z\n",
        )
        .unwrap();
        let r = record("evo test", &[ncbi], &d).unwrap();
        assert_eq!(r["inputs"][0]["source_url"], "https://n/r");
        assert_eq!(r["inputs"][0]["md5"], "cafe");
        fs::write(d.join("raw/ncbi/asm/manifest.tsv"), "assembly\tsource_url\nGCF_1\thttps://n/r\n").unwrap();
        assert_eq!(
            record("evo test", &[d.join("raw/ncbi/asm/asm_report.txt")], &d).unwrap()["inputs"][0]["source_url"],
            Value::Null,
            "no file column"
        );
        let r = record("evo test", &[listed.clone(), stale.clone(), unlisted.clone(), listed], &d).unwrap();
        let inputs = r["inputs"].as_array().unwrap();
        assert_eq!(inputs.len(), 3, "each file once");
        assert_eq!(
            inputs[0],
            json!({"file": "raw/c.txt", "bytes": 0, "md5": "d41d8cd98f00b204e9800998ecf8427e", "source_url": null, "retrieved_utc": null})
        );
        assert_eq!(inputs[1]["md5"], "e2fc714c4727ee9395f324cd2e7f331f", "the manifest is for another size: read");
        assert_eq!(
            inputs[2],
            json!({"file": "raw/src/sub/a.gz", "bytes": 3, "md5": "feed", "source_url": "https://x/a.gz", "retrieved_utc": "2026-01-01T00:00:00Z"})
        );
        assert_eq!(r["code"]["script"], "evo test");
        assert_eq!(r["code"]["sha256"].as_str().unwrap().len(), 64);
        let built = r["built_utc"].as_str().unwrap();
        assert!(built.len() == 20 && built.ends_with('Z') && built.as_bytes()[10] == b'T', "{built}");
        assert!(record("evo test", &[d.join("missing")], &d).is_err());
        fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn dates_are_counted_right() {
        assert_eq!(utc_at(0), "1970-01-01T00:00:00Z");
        assert_eq!(utc_at(951_782_400), "2000-02-29T00:00:00Z");
        assert_eq!(utc_at(1_796_400_034), "2026-12-04T16:00:34Z");
        assert_eq!(utc_at(4_102_444_799), "2099-12-31T23:59:59Z");
        assert!(utc_now().as_str() > "2026");
    }
}
