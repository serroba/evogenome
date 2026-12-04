//! `evo build calls`: compact copies of the archaic genomes, read once from their VCFs (see calls.rs).
//!
//! The MPI-EVA VCFs list every letter of the genome, about 50 GB of compressed text per genome. This step reads
//! each one a last time; the copies are about 50 MB per genome and give exactly the same rows back.
//!
//! 1. Reference letters: the GRCh37 FASTA of 1000 Genomes, split by `calls::reference`, and checked against the
//!    FASTA's own index (.fai):            <data>/build/v0/reference/GRCh37/<chrom>.bin
//! 2. Compact copies, per genome and chromosome, made in a folder of their own and then moved into place:
//!    <data>/build/v0/calls/<who>/<chrom>.calls
//!    <data>/build/v0/calls/<who>/<chrom>.report.tsv   what was kept: rows, confident letters by kind, mismatches
//!    <data>/build/v0/calls/<who>/manifest.tsv         size and MD5 of each copy, and the VCF it was made from
//!
//! <data> is $EVOGENOME_DATA_DIR. A copy that exists is kept unless --force. The manifest has the columns
//! pipeline/provenance.py reads (file, source_url, bytes, md5, retrieved_utc), so later steps record the copies
//! without reading them again.

use std::collections::HashMap;
use std::fs;
use std::io::{self, Write};
use std::path::{Path, PathBuf};
use std::process::{ChildStdout, Command, Stdio};
use std::sync::{mpsc, Mutex};
use std::thread;
use std::time::{SystemTime, UNIX_EPOCH};

use crate::{calls, hash};

pub const CHROMS: [&str; 23] =
    ["1", "2", "3", "4", "5", "6", "7", "8", "9", "10", "11", "12", "13", "14", "15", "16", "17", "18", "19", "20", "21", "22", "X"];
pub const WHO: [&str; 2] = ["Altai", "Denisova"];
const MANIFEST: [&str; 8] = ["file", "source_url", "bytes", "md5", "retrieved_utc", "made_from", "made_from_bytes", "evo_sha256"];

pub struct Options {
    pub force: bool,
    pub jobs: usize,
    pub who: Vec<String>,
    pub chroms: Vec<String>,
}

impl Default for Options {
    fn default() -> Self {
        Options { force: false, jobs: 4, who: WHO.map(String::from).to_vec(), chroms: CHROMS.map(String::from).to_vec() }
    }
}

fn fail(msg: impl Into<String>) -> io::Error {
    io::Error::other(msg.into())
}

struct Paths {
    data: PathBuf,
    fasta: PathBuf,
    reference: PathBuf,
    calls: PathBuf,
}

impl Paths {
    fn new(data: &Path) -> Paths {
        let build = data.join("build").join("v0");
        Paths {
            data: data.into(),
            fasta: data.join("raw/1000genomes/GRCh37/human_g1k_v37.fasta.gz"), // with its .fai next to it
            reference: build.join("reference").join("GRCh37"),
            calls: build.join("calls"),
        }
    }

    fn vcf(&self, who: &str, chrom: &str) -> PathBuf {
        self.data.join("raw/mpi-eva/VCF").join(who).join(format!("chr{chrom}_mq25_mapab100.vcf.gz"))
    }

    fn copy(&self, who: &str, chrom: &str) -> PathBuf {
        self.calls.join(who).join(format!("{chrom}.calls"))
    }
}

/// The time of day (UTC), for the log.
fn clock() -> String {
    let s = SystemTime::now().duration_since(UNIX_EPOCH).map_or(0, |d| d.as_secs()) % 86_400;
    format!("{:02}:{:02}:{:02}", s / 3600, s / 60 % 60, s % 60)
}

fn thousands(n: u64) -> String {
    let s = n.to_string();
    let mut out = String::new();
    for (i, c) in s.chars().enumerate() {
        if i > 0 && (s.len() - i).is_multiple_of(3) {
            out.push(',');
        }
        out.push(c);
    }
    out
}

/// Runs `f` on the decompressed text of `source` (through `gzip -dc`). With `warning_ok`, gzip's status 2 (a
/// warning, such as "trailing garbage ignored") is not a failure.
fn gunzip<T>(source: &Path, warning_ok: bool, f: impl FnOnce(ChildStdout) -> io::Result<T>) -> io::Result<T> {
    let mut child = Command::new("gzip").arg("-dc").arg(source).stdout(Stdio::piped()).spawn()?;
    let result = f(child.stdout.take().expect("piped stdout"));
    let status = child.wait()?;
    let value = result?;
    if !(status.success() || warning_ok && status.code() == Some(2)) {
        return Err(fail(format!("gzip -dc {} failed ({status})", source.display())));
    }
    Ok(value)
}

/// Every chromosome's letters as long as the FASTA's own index (.fai) says.
fn check_reference(p: &Paths, chroms: &[String]) -> io::Result<()> {
    let fai = p.fasta.with_extension("fai");
    let text = fs::read_to_string(&fai).map_err(|e| fail(format!("{}: {e}", fai.display())))?;
    let lengths: HashMap<&str, u64> =
        text.lines().filter_map(|l| l.split('\t').collect::<Vec<_>>().get(..2).and_then(|f| Some((f[0], f[1].parse().ok()?)))).collect();
    for c in chroms {
        let path = p.reference.join(format!("{c}.bin"));
        let have = fs::metadata(&path).map_or(0, |m| m.len());
        let want = lengths.get(c.as_str()).copied();
        if Some(have) != want {
            let want = want.map_or("nothing".into(), thousands);
            return Err(fail(format!("{}: {} letters, but the FASTA index says {want}", path.display(), thousands(have))));
        }
    }
    Ok(())
}

/// Makes one compact copy and returns its report.
fn compact_one(p: &Paths, who: &str, chrom: &str) -> io::Result<String> {
    let dir = p.calls.join(who);
    let work = dir.join(format!(".work-{chrom}"));
    fs::create_dir_all(&work)?;
    let vcf = p.vcf(who, chrom);
    let mut report = Vec::new();
    gunzip(&vcf, false, |text| calls::compact(text, &p.reference, &work, &mut report))?;
    let made = work.join(format!("{chrom}.calls"));
    if !made.exists() {
        return Err(fail(format!("{} holds no rows for chromosome {chrom}", vcf.display())));
    }
    fs::write(dir.join(format!("{chrom}.report.tsv")), &report)?;
    fs::rename(made, p.copy(who, chrom))?;
    fs::remove_dir(&work)?;
    Ok(String::from_utf8_lossy(&report).into_owned())
}

/// One row per copy: the columns provenance.py reads, plus the VCF it was made from. Rows of other copies stay.
fn write_manifest(p: &Paths, who: &str, chroms: &[String], evo_sha: &str) -> io::Result<()> {
    let path = p.calls.join(who).join("manifest.tsv");
    let mut rows: HashMap<String, Vec<String>> = HashMap::new();
    if let Ok(text) = fs::read_to_string(&path) {
        let mut lines = text.lines();
        let head: Vec<&str> = lines.next().unwrap_or_default().split('\t').collect();
        for line in lines {
            let f: Vec<&str> = line.split('\t').collect();
            let get = |name: &str| head.iter().position(|h| *h == name).and_then(|i| f.get(i)).unwrap_or(&"").to_string();
            rows.insert(get("file"), MANIFEST.iter().map(|c| get(c)).collect());
        }
    }
    for c in chroms {
        let (copy, vcf) = (p.copy(who, c), p.vcf(who, c));
        let made_from = vcf.strip_prefix(&p.data).unwrap_or(&vcf).to_string_lossy().replace('\\', "/");
        let file = format!("{c}.calls");
        let row = [
            file.clone(),
            String::new(),
            fs::metadata(&copy)?.len().to_string(),
            hash::md5_file(&copy)?,
            String::new(),
            made_from,
            fs::metadata(&vcf)?.len().to_string(),
            evo_sha.to_string(),
        ];
        rows.insert(file, row.to_vec());
    }
    let mut names: Vec<&String> = rows.keys().collect();
    names.sort_by_key(|n| (n.len(), n.as_str()));
    let mut out = MANIFEST.join("\t") + "\n";
    for n in names {
        out += &(rows[n].join("\t") + "\n");
    }
    fs::write(path, out)
}

pub fn run(opts: &Options, data: &Path, log: &mut impl Write) -> io::Result<()> {
    let p = Paths::new(data);
    let chroms = &opts.chroms;
    if opts.force || !chroms.iter().all(|c| p.reference.join(format!("{c}.bin")).exists()) {
        writeln!(log, "{} == reference letters", clock())?;
        // 1000 Genomes' FASTA ends in bytes gzip warns about; every letter is there, as the index check confirms
        gunzip(&p.fasta, true, |text| calls::reference(text, &p.reference))?;
    }
    check_reference(&p, chroms)?; // every run, so letters left by a failed run are never taken as good
    let evo_sha = hash::sha256_file(&std::env::current_exe()?)?;
    let mut todo: Vec<(String, String)> = Vec::new();
    for w in &opts.who {
        fs::create_dir_all(p.calls.join(w))?;
        for c in chroms {
            if p.vcf(w, c).exists() && (opts.force || !p.copy(w, c).exists()) {
                todo.push((w.clone(), c.clone()));
            }
        }
    }
    todo.reverse(); // workers take from the end: first chromosomes first
    let queue = Mutex::new(todo);
    let (tx, rx) = mpsc::channel::<(String, String, io::Result<String>)>();
    let mut made: HashMap<String, Vec<String>> = HashMap::new();
    let mut first_error = None;
    thread::scope(|s| -> io::Result<()> {
        for _ in 0..opts.jobs.max(1) {
            let (tx, queue, p) = (tx.clone(), &queue, &p);
            s.spawn(move || {
                while let Some((w, c)) = queue.lock().expect("queue").pop() {
                    let r = compact_one(p, &w, &c);
                    if tx.send((w, c, r)).is_err() {
                        break;
                    }
                }
            });
        }
        drop(tx);
        for (w, c, r) in rx {
            match r {
                Ok(report) => {
                    let last: Vec<u64> = report.lines().last().unwrap_or_default().split('\t').map(|x| x.parse().unwrap_or(0)).collect();
                    let (rows, mismatches) = (last.get(1).copied().unwrap_or(0), last.get(7).copied().unwrap_or(0));
                    writeln!(
                        log,
                        "{}    {w} chromosome {c}: {} rows, {} reference mismatches",
                        clock(),
                        thousands(rows),
                        thousands(mismatches)
                    )?;
                    made.entry(w).or_default().push(c);
                }
                Err(e) => {
                    // the others go on: every copy that can be made is made, and the first failure is reported
                    first_error.get_or_insert(e);
                }
            }
        }
        Ok(())
    })?;
    for w in &opts.who {
        if let Some(cs) = made.get(w) {
            write_manifest(&p, w, cs, &evo_sha)?;
        }
    }
    if let Some(e) = first_error {
        return Err(e);
    }
    writeln!(log, "{} == {} compact copies made", clock(), made.values().map(Vec::len).sum::<usize>())
}

#[cfg(test)]
mod tests {
    use super::*;

    const HEAD: &str = "##fileformat=VCFv4.1\n#CHROM\tPOS\tID\tREF\tALT\tQUAL\tFILTER\tINFO\tFORMAT\tX\n";

    fn tmp(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("evo-build-calls-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(&d).unwrap();
        d
    }

    fn put(path: &Path, bytes: &[u8]) {
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, bytes).unwrap();
    }

    /// A FASTA of chromosomes 1 (40 letters) and 2, with bytes after the end like the real one, its index, and
    /// one VCF of chromosome 1 per genome.
    fn plant(d: &Path) -> Paths {
        let p = Paths::new(d);
        let one = "ACGT".repeat(10);
        let mut fasta =
            crate::gzip::gzip(format!(">1 dna:chromosome\n{}\n{}\n>2\nGG\n>GL000192.1\nAC\n", &one[..30], &one[30..]).as_bytes());
        fasta.extend([0u8; 16]);
        put(&p.fasta, &fasta);
        put(&p.fasta.with_extension("fai"), b"1\t40\t0\t30\t31\n2\t2\t0\t2\t3\nGL000192.1\t2\t0\t2\t3\n");
        let row = |pos: usize, gt: &str| {
            let r = &one[pos - 1..pos];
            let alt = if gt == "0/0" {
                "."
            } else if r == "A" {
                "G"
            } else {
                "A"
            };
            format!("1\t{pos}\t.\t{r}\t{alt}\t.\t.\t.\tGT:GQ\t{gt}:50\n")
        };
        for (who, gts) in [("Altai", ["0/0", "0/1", "1/1"]), ("Denisova", ["1/1", "0/0", "0/0"])] {
            let body: String = (1..=30).map(|pos| row(pos, gts[pos % 3])).collect();
            put(&p.vcf(who, "1"), &crate::gzip::gzip(format!("{HEAD}{body}").as_bytes()));
        }
        p
    }

    fn opts(chroms: &[&str]) -> Options {
        Options { jobs: 2, chroms: chroms.iter().map(|c| c.to_string()).collect(), ..Options::default() }
    }

    fn go(o: &Options, d: &Path) -> io::Result<String> {
        let mut log = Vec::new();
        run(o, d, &mut log)?;
        Ok(String::from_utf8(log).unwrap())
    }

    #[test]
    fn copies_every_genome_once_with_a_manifest() {
        let d = tmp("ok");
        let p = plant(&d);
        let log = go(&opts(&["1", "2"]), &d).unwrap();
        assert!(log.contains("== reference letters"), "{log}");
        assert!(log.contains("Altai chromosome 1: 30 rows, 0 reference mismatches"), "{log}");
        assert!(log.ends_with("== 2 compact copies made\n"), "{log}");
        assert_eq!(fs::read(p.reference.join("1.bin")).unwrap(), "ACGT".repeat(10).as_bytes());
        assert!(!p.reference.join("GL000192.1.bin").exists());
        let copy = p.copy("Denisova", "1");
        assert!(fs::read(&copy).unwrap().starts_with(b"EVOCALL1\x011"));
        let report = fs::read_to_string(p.calls.join("Denisova/1.report.tsv")).unwrap();
        assert_eq!(report.lines().last().unwrap(), "1\t30\t0\t20\t0\t10\t0\t0\t0");
        let manifest = fs::read_to_string(p.calls.join("Denisova/manifest.tsv")).unwrap();
        let lines: Vec<&str> = manifest.lines().collect();
        assert_eq!(lines[0], MANIFEST.join("\t"));
        let f: Vec<&str> = lines[1].split('\t').collect();
        assert_eq!(
            (f[0], f[2], f[3]),
            ("1.calls", fs::metadata(&copy).unwrap().len().to_string().as_str(), hash::md5_file(&copy).unwrap().as_str())
        );
        assert_eq!(f[5], "raw/mpi-eva/VCF/Denisova/chr1_mq25_mapab100.vcf.gz");
        assert_eq!(f[7].len(), 64);
        assert!(!p.calls.join("Denisova/.work-1").exists());

        // what exists is kept; --force makes it again, and the manifest keeps one row per copy
        assert!(go(&opts(&["1", "2"]), &d).unwrap().ends_with("== 0 compact copies made\n"));
        let again = Options { force: true, who: vec!["Altai".into()], ..opts(&["1"]) };
        let log = go(&again, &d).unwrap();
        assert!(log.contains("== reference letters") && log.ends_with("== 1 compact copies made\n"), "{log}");
        assert_eq!(fs::read_to_string(p.calls.join("Altai/manifest.tsv")).unwrap().lines().count(), 2);
        fs::remove_dir_all(d).unwrap();
    }

    #[test]
    fn failures_stop_the_step() {
        let d = tmp("bad");
        let p = plant(&d);
        put(&p.fasta.with_extension("fai"), b"1\t5\t0\t60\t61\n");
        assert!(go(&opts(&["1"]), &d).unwrap_err().to_string().contains("40 letters, but the FASTA index says 5"));
        put(&p.fasta.with_extension("fai"), b"1\t40\t0\t60\t61\n");
        assert!(go(&opts(&["1", "2"]), &d).unwrap_err().to_string().contains("2.bin: 2 letters, but the FASTA index says nothing"));
        fs::remove_file(p.fasta.with_extension("fai")).unwrap();
        assert!(go(&opts(&["9"]), &d).unwrap_err().to_string().contains("human_g1k_v37.fasta.fai"));
        put(&p.fasta, b"not gzip");
        assert!(go(&opts(&["9"]), &d).unwrap_err().to_string().contains("gzip -dc"));

        let d2 = tmp("bad-vcf");
        let p2 = plant(&d2);
        put(&p2.vcf("Altai", "1"), &crate::gzip::gzip(HEAD.as_bytes()));
        let e = go(&opts(&["1"]), &d2).unwrap_err().to_string();
        assert!(e.contains("holds no rows for chromosome 1"), "{e}");
        assert!(p2.copy("Denisova", "1").exists(), "the other genome's copy is still made");
        assert!(fs::read_to_string(p2.calls.join("Denisova/manifest.tsv")).unwrap().contains("1.calls"));
        put(&p2.vcf("Altai", "1"), b"not gzip");
        assert!(go(&opts(&["1"]), &d2).unwrap_err().to_string().contains("gzip -dc"));
        fs::remove_dir_all(d).unwrap();
        fs::remove_dir_all(d2).unwrap();
    }

    #[test]
    fn numbers_get_thousands_separators() {
        assert_eq!([thousands(0), thousands(999), thousands(1000), thousands(47_198_696)], ["0", "999", "1,000", "47,198,696"]);
        assert_eq!(clock().len(), 8);
    }
}
