//! evo: Evogenome's native data tools.
//!
//!   gzip -dc A.vcf.gz | evo vcf count [--window N]           > A.tsv
//!   gzip -dc A.vcf.gz | evo vcf pair B.vcf.gz [--window N]   > A_vs_B.tsv
//!   evo zarr archaic COUNTS_DIR OUT.zarr --individuals Altai,Denisova --window N
//!
//! Build: cargo build --release --manifest-path rust/Cargo.toml   (binary: rust/target/release/evo)

mod archaic;
mod gzip;
mod vcf;
mod zarr;

use std::io::{self, BufWriter, Write};
use std::path::Path;
use std::process::ExitCode;

const USAGE: &str = "usage:
  evo vcf count [--window N]             (VCF text on standard input)
  evo vcf pair B.vcf.gz [--window N]     (VCF text of A on standard input)
  evo zarr archaic COUNTS_DIR OUT.zarr --individuals A,B --window N";

/// Removes `--name value` from args and returns the value.
fn take_opt(args: &mut Vec<String>, name: &str) -> Option<String> {
    let i = args.iter().position(|a| a == name)?;
    let v = args.get(i + 1).cloned();
    args.drain(i..(i + 2).min(args.len()));
    v
}

fn run() -> Result<(), String> {
    let mut args: Vec<String> = std::env::args().skip(1).collect();
    let window = match take_opt(&mut args, "--window") {
        Some(w) => w.parse::<u64>().ok().filter(|&w| w > 0).ok_or("--window needs a positive whole number")?,
        None => vcf::DEFAULT_WINDOW,
    };
    let individuals = take_opt(&mut args, "--individuals");
    let args: Vec<&str> = args.iter().map(String::as_str).collect();
    let mut out = BufWriter::new(io::stdout().lock());
    let result = match args.as_slice() {
        ["vcf", "count"] => vcf::count(io::stdin().lock(), window, &mut out),
        ["vcf", "pair", other] => vcf::pair(io::stdin().lock(), other, window, &mut out),
        ["zarr", "archaic", counts, dest] => {
            let who = individuals.ok_or("--individuals is required")?;
            let who: Vec<&str> = who.split(',').filter(|s| !s.is_empty()).collect();
            archaic::build(Path::new(counts), Path::new(dest), &who, window)
        }
        _ => return Err(USAGE.into()),
    };
    match result.and_then(|_| out.flush()) {
        Err(e) if e.kind() != io::ErrorKind::BrokenPipe => Err(format!("evo: {e}")),
        _ => Ok(()),
    }
}

fn main() -> ExitCode {
    match run() {
        Ok(()) => ExitCode::SUCCESS,
        Err(msg) => {
            eprintln!("{msg}");
            ExitCode::from(2)
        }
    }
}
