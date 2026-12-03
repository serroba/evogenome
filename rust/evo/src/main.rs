//! evo: Evogenome's native data tools.
//!
//!   gzip -dc A.vcf.gz | evo vcf count            > A.tsv
//!   gzip -dc A.vcf.gz | evo vcf pair B.vcf.gz    > A_vs_B.tsv
//!
//! Build: cargo build --release --manifest-path rust/Cargo.toml   (binary: rust/target/release/evo)

mod vcf;

use std::io::{self, BufWriter, Write};
use std::process::ExitCode;

const USAGE: &str = "usage: evo vcf count  |  evo vcf pair B.vcf.gz   (VCF text on standard input)";

fn main() -> ExitCode {
    let args: Vec<String> = std::env::args().skip(1).collect();
    let args: Vec<&str> = args.iter().map(String::as_str).collect();
    let stdin = io::stdin().lock();
    let mut out = BufWriter::new(io::stdout().lock());
    let result = match args.as_slice() {
        ["vcf", "count"] => vcf::count(stdin, &mut out),
        ["vcf", "pair", other] => vcf::pair(stdin, other, &mut out),
        _ => {
            eprintln!("{USAGE}");
            return ExitCode::from(2);
        }
    };
    match result.and_then(|_| out.flush()) {
        Ok(()) => ExitCode::SUCCESS,
        Err(e) if e.kind() == io::ErrorKind::BrokenPipe => ExitCode::SUCCESS,
        Err(e) => {
            eprintln!("evo: {e}");
            ExitCode::FAILURE
        }
    }
}
