//! Independently exercise SMT encodings without the CLI edge-corpus fast rejection.
use parity_core::{Domain, Language, lower, obligation};
use std::{
    io::Write,
    process::{Command, Stdio},
};
#[test]
fn adversarial_programs_never_receive_false_unsat() {
    for (original, candidate) in [
        ("x||100", "x??100"),
        ("x>y?x:y", "Math.max(x,y)"),
        ("(x+1)-1", "x"),
        ("x===x", "true"),
        ("x*0", "0"),
        ("x&&y", "y&&x"),
    ] {
        let left = lower(
            &format!("const f=(x,y)=>{original};"),
            Language::TypeScript,
            true,
        )
        .unwrap();
        let right = lower(
            &format!("const f=(x,y)=>{candidate};"),
            Language::TypeScript,
            true,
        )
        .unwrap();
        let query = obligation(
            &left,
            &right,
            &[Domain::NumberUndefined, Domain::Number],
            1000,
        )
        .unwrap();
        let mut child = Command::new("timeout")
            .args(["3", "z3", "-in", "-smt2"])
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .unwrap();
        child
            .stdin
            .take()
            .unwrap()
            .write_all(query.as_bytes())
            .unwrap();
        let output = child.wait_with_output().unwrap();
        let response = String::from_utf8_lossy(&output.stdout);
        assert!(
            !response.starts_with("unsat"),
            "false positive {original} vs {candidate}: {response}"
        );
        assert!(
            response.starts_with("sat") || response.starts_with("unknown"),
            "invalid encoding: {response}"
        );
    }
}
