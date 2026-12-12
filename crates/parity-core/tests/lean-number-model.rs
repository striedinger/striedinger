//! Kernel-reduced conformance examples connect the formal decoder to an independent JS engine.
use parity_core::{Certificate, Domain, number_model};
use std::{
    fmt::Write as FmtWrite,
    io::Write,
    process::{Command, Stdio},
};
fn build(original: &str, candidate: &str, domains: &[Domain]) -> Result<Certificate, String> {
    Certificate::build(
        original,
        candidate,
        [parity_core::Language::TypeScript; 2],
        domains,
    )
}
fn lean(script: &str) -> std::process::Output {
    let mut child = Command::new("timeout")
        .args(["20", "lean", "-M2048", "-T200000", "--stdin"])
        .env_remove("LEAN_PATH")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .unwrap();
    child
        .stdin
        .take()
        .unwrap()
        .write_all(script.as_bytes())
        .unwrap();
    child.wait_with_output().unwrap()
}
#[test]
fn checked_number_bridge_instantiates_exact_binary64_ir() {
    let certificate = build(
        "const f=(a,b)=>(a&b)|(a^b);",
        "const f=(a,b)=>a|b;",
        &[Domain::Number, Domain::Number],
    )
    .unwrap();
    let output = lean(&certificate.lean_obligation().unwrap());
    assert!(
        output.status.success(),
        "{} {}",
        String::from_utf8_lossy(&output.stdout),
        String::from_utf8_lossy(&output.stderr)
    );
    let text = String::from_utf8_lossy(&output.stdout);
    assert!(!text.contains("sorry"));
    assert!(text.contains("Parity.Certificate.checked"));
    assert!(!text.contains("native"));
}
#[test]
fn tampered_obligation_is_rejected_by_lean_itself() {
    let certificate = build(
        "const f=(a,b)=>(a&b)|(a^b);",
        "const f=(a,b)=>a|b;",
        &[Domain::Number, Domain::Number],
    )
    .unwrap();
    let script = certificate.lean_obligation().unwrap().replace(
        "def candidate : Expr := (.or (.input 0) (.input 1))",
        "def candidate : Expr := (.and (.input 0) (.input 1))",
    );
    let output = lean(&script);
    assert!(
        !output.status.success(),
        "Lean accepted a mutated candidate IR"
    );
}
#[test]
fn raw_binary64_to_int32_matches_node_with_kernel_checked_examples() {
    let mut bits = vec![
        0_u64,
        0x8000_0000_0000_0000,
        0x7ff0_0000_0000_0000,
        0xfff0_0000_0000_0000,
        0x7ff8_0000_0000_0001,
        1,
        0x000f_ffff_ffff_ffff,
        0x0010_0000_0000_0000,
        0x3ff0_0000_0000_0000,
        0xbff8_0000_0000_0000,
        0x41e0_0000_0000_0000,
        0x41f0_0000_0000_0000,
        0x433f_ffff_ffff_ffff,
        0x7fef_ffff_ffff_ffff,
    ];
    let mut state = 0x9e37_79b9_7f4a_7c15_u64;
    for _ in 0..128 {
        state ^= state << 13;
        state ^= state >> 7;
        state ^= state << 17;
        bits.push(state);
    }
    let literals = bits
        .iter()
        .map(|n| format!("'{n:016x}'"))
        .collect::<Vec<_>>()
        .join(",");
    let script = format!(
        "const bits=[{literals}];console.log(JSON.stringify(bits.map(h=>{{const d=new DataView(new ArrayBuffer(8));d.setBigUint64(0,BigInt('0x'+h));return d.getFloat64(0)>>>0;}})));"
    );
    let output = Command::new("timeout")
        .args(["5", "node", "--max-old-space-size=64", "-e", &script])
        .output()
        .unwrap();
    assert!(output.status.success());
    let expected: Vec<u32> = serde_json::from_slice(&output.stdout).unwrap();
    assert_eq!(bits.len(), expected.len());
    let mut script = number_model().to_string();
    script.push_str("\nset_option maxRecDepth 8192\nset_option exponentiation.threshold 2048\nopen Parity.NumberModel\n");
    for (bits, expected) in bits.iter().zip(expected) {
        let _ = writeln!(
            script,
            "example : (toInt32 (decode (BitVec.ofNat 64 {bits}))).toNat = {expected} := by decide"
        );
    }
    let output = lean(&script);
    assert!(
        output.status.success(),
        "{} {}",
        String::from_utf8_lossy(&output.stdout),
        String::from_utf8_lossy(&output.stderr)
    );
}
