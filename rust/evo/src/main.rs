//! evo: Evogenome's native data tools.
//!
//!   gzip -dc A.vcf.gz | evo vcf count [--window N]           > A.tsv
//!   gzip -dc A.vcf.gz | evo vcf pair B.vcf.gz [--window N]   > A_vs_B.tsv
//!   evo zarr archaic COUNTS_DIR OUT.zarr --individuals Altai,Denisova --window N
//!   evo match A.fa B.fa [--exhaustive]                        > matches.tsv   (reciprocal best hits)
//!   evo align PROTEIN_A PROTEIN_B                             (one alignment, as JSON)
//!   evo family PROTEINS.fa ROOT                               (one gene family compared and drawn as a tree, as JSON; family.rs)
//!   gzip -dc hg19.panTro6.net.axt.gz | evo chimp OUTDIR      (one file of chimpanzee letters per chromosome)
//!   evo three ALTAI DENISOVA PEOPLE MASK CHIMP.bin [--window N] [--sites OUT.tsv] [--reference DIR]   > patterns.tsv
//!   gzip -dc human_g1k_v37.fasta.gz | evo reference OUTDIR   (one file of reference letters per chromosome)
//!   gzip -dc A.vcf.gz | evo compact REFDIR OUTDIR            (a compact copy of one archaic genome)  > report.tsv
//!   evo calls count A.calls --reference DIR [--window N]     (the same as `vcf count`, from a compact copy)
//!   evo build calls [--force] [--jobs N] [--who Altai,Denisova] [--chroms 1,2,X]   (compact copies of every archaic
//!                                                               genome, in $EVOGENOME_DATA_DIR; see build_calls.rs)
//!   evo build three [--force] [--jobs N] [--chroms 1,2,X]        (the "Three kinds of human" chapter; build_three.rs)
//!   evo build traits [--sites FILE]                            (a few letters linked to looks, read in everyone; build_traits.rs)
//!   evo build reading [GENE]                                   (one gene's letters in each genome, for the browser
//!                                                               to read into protein itself; build_reading.rs)
//!   evo calls pair A.calls B.calls --reference DIR [--window N]
//!   evo build letters [--force] [--jobs N]                     (two-bit copies of every genome's letters; letters.rs)
//!   evo build synteny [AXT]                                    (chimpanzee chromosome per human stretch; build_synteny.rs)
//!   evo build relatives [COUNTS_DIR]                           (genome-wide archaic numbers; build_relatives.rs)
//!   evo build sex-chromosomes                                  (the X and the Y of individual people; build_sex_chromosomes.rs)
//!   evo build structures ID... [--onto REF]                    (3D protein structures; build_structures.rs)
//!   evo build matches [--force] [--min-length N]               (the "Compare two" chapter; build_matches.rs)
//!   evo build archaic [WHO] [--genes FILE]                     (an archaic genome gene by gene; build_archaic.rs)
//!   evo build archaic-letters [--chroms 1,2,X]                  (the archaic genomes letter by letter on GRCh38; archaic_letters.rs)
//!   evo build genome [SLUG...] [--search-only]                 (an NCBI assembly into the explorer's files; build_genome.rs)
//!
//! Build: cargo build --release --manifest-path rust/Cargo.toml   (binary: rust/target/release/evo)

mod archaic;
mod archaic_letters;
mod build_archaic;
mod build_calls;
mod build_genome;
mod build_matches;
mod build_reading;
mod build_relatives;
mod build_sex_chromosomes;
mod build_structures;
mod build_synteny;
mod build_three;
mod build_traits;
mod calls;
mod family;
mod genetics;
mod gzip;
mod hash;
mod jobs;
mod letters;
mod liftover;
mod matches;
mod protein;
mod provenance;
mod three;
mod vcf;
mod zarr;

use std::io::{self, BufWriter, Read, Write};
use std::path::Path;
use std::process::ExitCode;

const USAGE: &str = "usage:
  evo vcf count [--window N]             (VCF text on standard input)
  evo vcf pair B.vcf.gz [--window N]     (VCF text of A on standard input)
  evo zarr archaic COUNTS_DIR OUT.zarr --individuals A,B --window N
  evo match A.fa B.fa [--exhaustive]     (reciprocal best hits between two protein sets)
  evo align PROTEIN_A PROTEIN_B          (one Smith-Waterman alignment, as JSON)
  evo family PROTEINS.fa ROOT            (one gene family compared and drawn as a tree, as JSON)
  evo chimp OUTDIR                       (UCSC .axt text on standard input)
  evo three ALTAI DENISOVA PEOPLE.vcf.gz MASK.bed CHIMP.bin [--window N] [--sites OUT.tsv] [--reference DIR]
                                         (ALTAI and DENISOVA: .vcf.gz, or .calls read with --reference)
  evo reference OUTDIR                   (GRCh37 FASTA text on standard input)
  evo compact REFDIR OUTDIR              (one archaic genome's VCF text on standard input)
  evo calls count A.calls --reference DIR [--window N]
  evo calls pair A.calls B.calls --reference DIR [--window N]
  evo build calls [--force] [--jobs N] [--who Altai,Denisova] [--chroms 1,2,X]   (data in $EVOGENOME_DATA_DIR)
  evo build three [--force] [--jobs N] [--chroms 1,2,X]          (the chapter Three kinds of human)
  evo build traits [--sites FILE]        (eye, skin and hair colour letters and more, for Three kinds of human)
  evo build reading [GENE]               (one gene's letters in every genome, for the browser to read; TAS2R38 by default)
  evo build letters [--force] [--jobs N]                         (two-bit copies of every genome's letters)
  evo build synteny [AXT]                (UCSC's hg19.panTro6 net in $EVOGENOME_DATA_DIR, or the file named)
  evo build relatives [COUNTS_DIR]       (the archaic counts in $EVOGENOME_DATA_DIR, or the folder named)
  evo build sex-chromosomes              (the X and the Y compared between individual people)
  evo build structures ID... [--onto REF]   (Protein Data Bank files in $EVOGENOME_DATA_DIR/raw/pdb)
  evo build matches [--force] [--min-length N]   (matched genes of every pair of organisms built)
  evo search-index [--rows N] [--postings N]   (the gene search files of the JSON rows on standard input)
  evo genetic-code                       (every codon of NCBI tables 1-5 and 11, as JSON)
  evo build genome [ecoli yeast arabidopsis fly fireant honeybee monarch housespider bonobo human] [--search-only]   (NCBI assemblies; all when none named)
  evo build archaic [Altai|Denisova|Vindija33.19] [--genes FILE]   (archaic differences in a few genes)
  evo build archaic-letters [--chroms 1,2,X]   (the archaic genomes letter by letter on GRCh38, with UCSC's hg19 to hg38 chain)";

/// Where the data is: $EVOGENOME_DATA_DIR, or the NAS share as the laptop mounts it.
fn data_dir() -> std::path::PathBuf {
    std::env::var_os("EVOGENOME_DATA_DIR").map_or_else(|| "/Volumes/home/evogenome-data".into(), std::path::PathBuf::from)
}

/// Removes `--name value` from args and returns the value.
fn take_opt(args: &mut Vec<String>, name: &str) -> Option<String> {
    let i = args.iter().position(|a| a == name)?;
    let v = args.get(i + 1).cloned();
    args.drain(i..(i + 2).min(args.len()));
    v
}

/// Runs one command. `args` excludes the program name; `input` is standard input, `out` standard output.
fn run(mut args: Vec<String>, input: impl Read, out: impl Write) -> Result<(), String> {
    let window = match take_opt(&mut args, "--window") {
        Some(w) => w.parse::<u64>().ok().filter(|&w| w > 0).ok_or("--window needs a positive whole number")?,
        None => vcf::DEFAULT_WINDOW,
    };
    let individuals = take_opt(&mut args, "--individuals");
    let sites = take_opt(&mut args, "--sites");
    let reference = take_opt(&mut args, "--reference");
    let jobs = take_opt(&mut args, "--jobs");
    let who = take_opt(&mut args, "--who");
    let chroms = take_opt(&mut args, "--chroms");
    let onto = take_opt(&mut args, "--onto");
    let min_length = take_opt(&mut args, "--min-length");
    let genes = take_opt(&mut args, "--genes");
    let search_only = args.iter().any(|a| a == "--search-only");
    let rows_opt = take_opt(&mut args, "--rows");
    let postings_opt = take_opt(&mut args, "--postings");
    let exhaustive = args.iter().any(|a| a == "--exhaustive");
    let force = args.iter().any(|a| a == "--force");
    args.retain(|a| a != "--exhaustive" && a != "--force" && a != "--search-only");
    let args: Vec<&str> = args.iter().map(String::as_str).collect();
    let mut out = BufWriter::new(out);
    let result = match args.as_slice() {
        ["vcf", "count"] => vcf::count(&mut vcf::VcfRows::new(vcf::Input::from_read(input)), window, &mut out),
        ["vcf", "pair", other] => vcf::Input::open(other).and_then(|b| {
            let (a, b) = (vcf::VcfRows::new(vcf::Input::from_read(input)), vcf::VcfRows::new(b));
            vcf::pair(Box::new(a), Box::new(b), window, &mut out)
        }),
        ["calls", "count", a] => {
            let mut refs = calls::References::new(Path::new(reference.as_deref().ok_or("--reference is required")?));
            calls::open(a, Some(&mut refs)).and_then(|mut s| vcf::count(&mut *s, window, &mut out))
        }
        ["calls", "pair", a, b] => {
            let mut refs = calls::References::new(Path::new(reference.as_deref().ok_or("--reference is required")?));
            calls::open(a, Some(&mut refs))
                .and_then(|a| Ok((a, calls::open(b, Some(&mut refs))?)))
                .and_then(|(a, b)| vcf::pair(a, b, window, &mut out))
        }
        ["build", "calls"] => {
            let mut o = build_calls::Options { force, ..build_calls::Options::default() };
            if let Some(j) = jobs {
                o.jobs = j.parse().ok().filter(|&j| j > 0).ok_or("--jobs needs a positive whole number")?;
            }
            if let Some(w) = who {
                o.who = w.split(',').filter(|s| !s.is_empty()).map(String::from).collect();
            }
            if let Some(c) = chroms {
                o.chroms = c.split(',').filter(|s| !s.is_empty()).map(String::from).collect();
            }
            build_calls::run(&o, &data_dir(), &mut out)
        }
        ["build", "three"] => {
            let mut o = build_three::Options { force, ..build_three::Options::default() };
            if let Some(j) = jobs {
                o.jobs = j.parse().ok().filter(|&j| j > 0).ok_or("--jobs needs a positive whole number")?;
            }
            if let Some(c) = chroms {
                o.chroms = c.split(',').filter(|s| !s.is_empty()).map(String::from).collect();
            }
            build_three::run(&o, &data_dir(), &mut out)
        }
        ["build", "reading"] => build_reading::run(&build_reading::Options::default(), &data_dir(), &mut out),
        ["build", "reading", gene] => build_reading::run(&build_reading::Options { gene: (*gene).to_string() }, &data_dir(), &mut out),
        ["build", "traits"] => {
            let list = match &sites {
                Some(f) => build_traits::read_traits(Path::new(f)),
                None => Ok(build_traits::default_traits()),
            };
            list.and_then(|t| build_traits::run(&t, &data_dir(), &mut out))
        }
        ["build", "letters"] => {
            let mut o = letters::Options { force, ..letters::Options::default() };
            if let Some(j) = jobs {
                o.jobs = j.parse().ok().filter(|&j| j > 0).ok_or("--jobs needs a positive whole number")?;
            }
            letters::run(&o, &data_dir(), &mut out)
        }
        ["build", "synteny"] => build_synteny::run(None, &data_dir(), &mut out),
        ["build", "synteny", axt] => build_synteny::run(Some(Path::new(axt)), &data_dir(), &mut out),
        ["build", "matches"] => {
            let mut o = build_matches::Options { force, ..build_matches::Options::default() };
            if let Some(n) = min_length {
                o.min_length = n.parse().map_err(|_| "--min-length needs a whole number")?;
            }
            build_matches::run(&o, &data_dir(), &mut out)
        }
        ["build", "structures", ids @ ..] if !ids.is_empty() => {
            ids.iter().try_for_each(|id| build_structures::build(id, onto.as_deref(), &data_dir(), &mut out))
        }
        ["search-index"] => {
            let mut text = String::new();
            let mut input = input;
            input.read_to_string(&mut text).map_err(|e| e.to_string())?;
            let rows = build_genome::search_rows(&text).map_err(|e| e.to_string())?;
            let per_file = rows_opt.as_deref().map_or(Ok(512), str::parse).map_err(|_| "--rows needs a positive whole number")?;
            let postings = postings_opt.as_deref().map_or(Ok(4096), str::parse).map_err(|_| "--postings needs a positive whole number")?;
            if per_file == 0 || postings == 0 {
                return Err("--rows and --postings need positive whole numbers".into());
            }
            writeln!(out, "{}", serde_json::json!(build_genome::search_index(&rows, per_file, postings)))
        }
        ["genetic-code"] => {
            let tables: serde_json::Map<String, serde_json::Value> = [1, 2, 3, 4, 5, 11]
                .iter()
                .map(|&t| (t.to_string(), genetics::table(t).into_iter().map(|(c, a)| (c, serde_json::json!(a.to_string()))).collect()))
                .collect();
            writeln!(out, "{}", serde_json::Value::Object(tables))
        }
        ["build", "genome", slugs @ ..] => build_genome::run(slugs, search_only, &data_dir(), &mut out),
        ["build", "archaic", rest @ ..] if rest.len() <= 1 => {
            let list = match &genes {
                Some(f) => build_archaic::read_genes(Path::new(f)),
                None => Ok(build_archaic::default_genes()),
            };
            list.and_then(|g| build_archaic::run(rest.first().copied().unwrap_or("Altai"), &g, &data_dir(), &mut out))
        }
        ["build", "archaic-letters"] => {
            let mut o = archaic_letters::Options::default();
            if let Some(c) = chroms {
                o.chroms = c.split(',').filter(|s| !s.is_empty()).map(String::from).collect();
            }
            archaic_letters::run(&o, &data_dir(), &mut out)
        }
        ["build", "sex-chromosomes"] => build_sex_chromosomes::run(&data_dir(), &mut out),
        ["build", "relatives"] => build_relatives::run(None, &data_dir(), &mut out),
        ["build", "relatives", counts] => build_relatives::run(Some(Path::new(counts)), &data_dir(), &mut out),
        ["reference", dir] => calls::reference(input, Path::new(dir)),
        ["compact", refdir, dir] => calls::compact(input, Path::new(refdir), Path::new(dir), &mut out),
        ["zarr", "archaic", counts, dest] => {
            let who = individuals.ok_or("--individuals is required")?;
            let who: Vec<&str> = who.split(',').filter(|s| !s.is_empty()).collect();
            archaic::build(Path::new(counts), Path::new(dest), &who, window)
        }
        ["chimp", dir] => three::chimp(input, Path::new(dir)),
        ["three", altai, denisova, people, mask, chimp] => {
            let files = three::Files { altai, denisova, people, mask, chimp, reference: reference.as_deref() };
            three::run(&files, window, sites.as_deref().map(Path::new), &mut out)
        }
        ["match", a, b] => matches::run(Path::new(a), Path::new(b), exhaustive, &mut out),
        ["family", file, root] => family::run(Path::new(file), root, &mut out),
        ["align", a, b] => {
            let al = protein::align_rows(&protein::encode(a.as_bytes()), &protein::encode(b.as_bytes()));
            let (ra, rb) = al.rows.unwrap_or_default();
            writeln!(
                out,
                "{{\"score\":{},\"bits\":{:.1},\"identical\":{},\"positive\":{},\"columns\":{},\"a\":[{},{}],\"b\":[{},{}],\"rows\":[\"{ra}\",\"{rb}\"]}}",
                al.score,
                protein::bits(al.score),
                al.identical,
                al.positive,
                al.length,
                al.a_range.0,
                al.a_range.1,
                al.b_range.0,
                al.b_range.1
            )
        }
        _ => return Err(USAGE.into()),
    };
    match result.and_then(|_| out.flush()) {
        Err(e) if e.kind() != io::ErrorKind::BrokenPipe => Err(format!("evo: {e}")),
        _ => Ok(()),
    }
}

fn main() -> ExitCode {
    match run(std::env::args().skip(1).collect(), io::stdin().lock(), io::stdout().lock()) {
        Ok(()) => ExitCode::SUCCESS,
        Err(msg) => {
            eprintln!("{msg}");
            ExitCode::from(2)
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn go(args: &str, input: &str) -> Result<String, String> {
        let mut out = Vec::new();
        run(args.split_whitespace().map(String::from).collect(), input.as_bytes(), &mut out)?;
        Ok(String::from_utf8(out).unwrap())
    }

    #[test]
    fn take_opt_removes_the_option_and_its_value() {
        let mut a: Vec<String> = ["x", "--w", "5", "y", "--last"].map(String::from).to_vec();
        assert_eq!(take_opt(&mut a, "--w").as_deref(), Some("5"));
        assert_eq!(take_opt(&mut a, "--nope"), None);
        assert_eq!(take_opt(&mut a, "--last"), None, "an option with no value");
        assert_eq!(a, ["x", "y"]);
    }

    #[test]
    fn wrong_commands_print_the_usage() {
        for args in ["", "vcf", "vcf count extra", "zarr archaic only-one"] {
            assert_eq!(go(args, "").unwrap_err(), USAGE, "{args:?}");
        }
    }

    #[test]
    fn build_calls_reads_its_options() {
        assert_eq!(go("build calls --jobs 0", ""), Err("--jobs needs a positive whole number".into()));
        let d = std::env::temp_dir().join(format!("evo-main-build-{}", std::process::id()));
        std::env::set_var("EVOGENOME_DATA_DIR", &d);
        let e = go("build calls --force --jobs 2 --who Altai", "").unwrap_err();
        assert!(e.contains("human_g1k_v37.fasta.gz"), "{e}");
        assert_eq!(go("build three --jobs x", ""), Err("--jobs needs a positive whole number".into()));
        let e = go("build three --force --jobs 1 --chroms 21", "").unwrap_err();
        assert!(e.contains("hg19.panTro6.net.axt.gz"), "{e}");
        assert_eq!(go("build letters --jobs -1", ""), Err("--jobs needs a positive whole number".into()));
        assert!(go("build letters --force --jobs 1", "").unwrap().contains("0 files packed"), "no letters yet");
        std::fs::create_dir_all(d.join("build/v0/human/seq")).unwrap();
        std::fs::write(d.join("build/v0/human/seq/1.seq"), "ACGTN").unwrap();
        assert!(go("build letters", "").unwrap().contains("1 files packed"));
        assert!(go("build synteny", "").unwrap_err().contains("hg19.panTro6.net.axt.gz: no such file"));
        let axt = d.join("a.axt");
        std::fs::write(&axt, "0 chr21 1 10 chr21 1 10 + 1\n").unwrap();
        assert!(go(&format!("build synteny {}", axt.display()), "").unwrap().contains("1 human chromosomes"));
        assert!(go("build relatives", "").is_err(), "no counts yet");
        std::fs::create_dir_all(d.join("counts/Altai")).unwrap();
        std::fs::write(d.join("counts/Altai/21.tsv"), "21\t0\t100\t1\t0\n").unwrap();
        assert!(go(&format!("build relatives {}", d.join("counts").display()), "").unwrap().contains("Altai: 1 chromosomes"));
        assert_eq!(go("build structures", "").unwrap_err(), USAGE, "no ids");
        assert!(go("build structures 2HHB --onto 1ABC", "").unwrap_err().contains("2HHB.pdb"));
        assert_eq!(go("build matches --min-length x", ""), Err("--min-length needs a whole number".into()));
        assert!(go("build matches --force --min-length 1", "").unwrap().contains("== proteins: {}"), "no organisms yet");
        let _ = std::fs::remove_dir_all(&d);
    }

    #[test]
    fn options_are_checked() {
        for w in ["0", "-1", "ten"] {
            assert_eq!(go(&format!("vcf count --window {w}"), "").unwrap_err(), "--window needs a positive whole number");
        }
        assert_eq!(go("zarr archaic a b", "").unwrap_err(), "--individuals is required");
    }

    #[test]
    fn vcf_count_reads_input_and_writes_output() {
        let line = "22\t15\t.\tA\tG\t.\t.\t.\tGT:GQ\t1/1:50\n";
        assert_eq!(go("vcf count --window 10", line).unwrap(), "22\t0\t0\t0\t0\n22\t1\t1\t0\t1\n");
    }

    #[test]
    fn compact_copies_are_written_and_counted_from_the_command_line() {
        let d = std::env::temp_dir().join(format!("evo-main-calls-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&d);
        let (refs, out) = (d.join("ref"), d.join("calls"));
        assert_eq!(go(&format!("reference {}", refs.display()), ">22 x\nACGTACGTACGTACGTACGT\n"), Ok(String::new()));
        let vcf = "22\t15\t.\tG\tC\t.\t.\t.\tGT:GQ\t1/1:50\n22\t16\t.\tT\t.\t.\t.\t.\tGT:GQ\t0/0:50\n";
        let report = go(&format!("compact {} {}", refs.display(), out.display()), vcf).unwrap();
        assert!(report.ends_with("22\t2\t0\t1\t0\t1\t0\t0\t0\n"), "{report}");
        let a = out.join("22.calls");
        let r = format!("--reference {}", refs.display());
        assert_eq!(go(&format!("calls count {} --window 10 {r}", a.display()), ""), go("vcf count --window 10", vcf));
        assert_eq!(go(&format!("calls pair {} {} {r}", a.display(), a.display()), "").unwrap(), "22\t0\t2\t1.0\t1.0\t0.00\t0\t0\n");
        for cmd in [format!("calls count {}", a.display()), format!("calls pair {} {}", a.display(), a.display())] {
            assert_eq!(go(&cmd, ""), Err("--reference is required".into()));
        }
        assert!(go(&format!("calls pair {} /nonexistent/b.calls {r}", a.display()), "").unwrap_err().contains("/nonexistent/b.calls"));
        std::fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn align_prints_the_alignment_as_json() {
        let out = go("align MKVLAWHHE KVLGWHH", "").unwrap();
        assert!(out.starts_with("{\"score\":"), "{out}");
        assert!(out.contains("\"rows\":[\"KVLAWHH\",\"KVLGWHH\"]"), "{out}");
        assert!(out.contains("\"identical\":6,"), "{out}");
    }

    #[test]
    fn family_reads_one_file() {
        let path = std::env::temp_dir().join(format!("evo-main-family-{}.fa", std::process::id()));
        std::fs::write(&path, ">a\nMKVLAWHHE\n>b\nMKVLGWHHE\n>c\nMKVLGWHHD\n").unwrap();
        assert!(go(&format!("family {} a", path.display()), "").unwrap().contains("\"tree\": [\"b\",\"c\"]"));
        std::fs::remove_file(&path).unwrap();
    }

    #[test]
    fn match_reads_two_protein_files_in_either_mode() {
        let dir = std::env::temp_dir().join(format!("evo-main-match-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        let p = "MKVLAWHHEDRSTPQWERTYIPASDFGHKLCVNMWQERTYIPASDFGHKLMNVCXQWERTYIP";
        let (a, b) = (dir.join("a.fa"), dir.join("b.fa"));
        std::fs::write(&a, format!(">ONE@1:0\n{p}\n")).unwrap();
        std::fs::write(&b, format!(">UNO@2:5\n{p}\n")).unwrap();
        for mode in ["", " --exhaustive"] {
            let out = go(&format!("match {} {}{mode}", a.display(), b.display()), "").unwrap();
            assert!(out.starts_with("ONE@1:0\tUNO@2:5\t"), "{mode:?}: {out}");
        }
        std::fs::remove_dir_all(&dir).unwrap();
    }

    #[test]
    fn failures_are_reported_with_the_program_name() {
        let e = go("vcf pair /nonexistent/b.vcf.gz", "").unwrap_err();
        assert!(e.starts_with("evo: gzip -dc /nonexistent/b.vcf.gz failed"), "{e}");
        let d = std::env::temp_dir().join(format!("evo-main-{}", std::process::id()));
        let e = go(&format!("zarr archaic {} {} --individuals A", d.join("none").display(), d.join("out").display()), "");
        // no counts at all is not an error: an empty store
        assert_eq!(e, Ok(String::new()));
        std::fs::remove_dir_all(&d).unwrap();
    }

    #[test]
    fn a_closed_output_is_not_an_error() {
        struct Closed;
        impl Write for Closed {
            fn write(&mut self, _: &[u8]) -> io::Result<usize> {
                Err(io::ErrorKind::BrokenPipe.into())
            }
            fn flush(&mut self) -> io::Result<()> {
                Err(io::ErrorKind::BrokenPipe.into())
            }
        }
        let line = "22\t15\t.\tA\tG\t.\t.\t.\tGT:GQ\t1/1:50\n";
        assert_eq!(run(vec!["vcf".into(), "count".into()], line.as_bytes(), Closed), Ok(()));
    }
}
