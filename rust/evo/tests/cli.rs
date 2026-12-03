//! The built `evo` binary: exit codes and where its messages go.

use std::io::Write;
use std::process::{Command, Stdio};

fn evo(args: &[&str], input: &str) -> (Option<i32>, String, String) {
    let mut child = Command::new(env!("CARGO_BIN_EXE_evo"))
        .args(args)
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    child.stdin.take().unwrap().write_all(input.as_bytes()).unwrap();
    let o = child.wait_with_output().unwrap();
    (o.status.code(), String::from_utf8(o.stdout).unwrap(), String::from_utf8(o.stderr).unwrap())
}

#[test]
fn success_writes_to_standard_output() {
    let (code, out, err) = evo(&["vcf", "count"], "1\t5\t.\tA\t.\t.\t.\t.\tGT:GQ\t0/0:60\n");
    assert_eq!((code, out.as_str(), err.as_str()), (Some(0), "1\t0\t1\t0\t0\n", ""));
}

#[test]
fn mistakes_exit_with_2_and_explain_on_standard_error() {
    let (code, out, err) = evo(&["nonsense"], "");
    assert_eq!((code, out.as_str()), (Some(2), ""));
    assert!(err.starts_with("usage:"), "{err}");
}
