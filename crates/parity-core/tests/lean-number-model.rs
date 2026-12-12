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
    static LEAN_PROCESS: std::sync::Mutex<()> = std::sync::Mutex::new(());
    let permit = LEAN_PROCESS.lock().unwrap();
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
    let output = child.wait_with_output().unwrap();
    drop(permit);
    assert_ne!(
        output.status.code(),
        Some(124),
        "Lean exceeded the 20-second test deadline"
    );
    output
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

#[test]
fn valid_ir_theorem_cannot_hide_a_wrong_source_translation() {
    let source = "const g=(x,y)=>x|y;";
    let script = build("const f=(a,b)=>(a&b)|(a^b);", source, &[Domain::Number; 2])
        .unwrap()
        .lean_obligation()
        .unwrap();
    for changed in [
        "const g=(x,y)=>x&y;",
        "const g=(x,y)=>x|x;",
        "const g=(x,y,z)=>x|y;",
    ] {
        let mutated = script.replace(
            &format!("{:?}", source.as_bytes()),
            &format!("{:?}", changed.as_bytes()),
        );
        assert_ne!(script, mutated);
        let output = lean(&mutated);
        let text = String::from_utf8_lossy(&output.stdout);
        assert_eq!(output.status.code(), Some(1), "{text}");
        assert!(text.contains("'Parity.Certificate.checkedIR' depends on axioms: [propext, Classical.choice, Quot.sound]"), "{text}");
        assert!(
            text.lines()
                .any(|line| line.contains("candidateTranslation") && line.contains("sorryAx")),
            "{text}"
        );
        assert!(!text.contains("PARITY_UNSUPPORTED"), "{text}");
    }
}

#[test]
fn restricted_grammar_rejects_ambiguous_and_out_of_scope_sources() {
    let mut script = build(
        "const f=x=>(x&x)|(x^x);",
        "const g=x=>x|x;",
        &[Domain::Number],
    )
    .unwrap()
    .lean_obligation()
    .unwrap();
    script.push_str("\nopen Parity.Source\nset_option maxRecDepth 8192\n");
    for source in [
        "const f=(x,x)=>x;",
        "const f=(x,y,z,w,v)=>x;",
        "const f=(x:number)=>x;",
        "const f=(x)\n=>x;",
        "function f(x){return\r\nx;}",
        "function f(x){const y=x\nreturn y;}",
        "function f(x){const x=x;return x;}",
        "const f=x=>x&&x;",
        "const f=x=>x||x;",
        "const f=x=>x;const g=x=>x;",
        "const f=x=>x/*comment*/;",
        "const f=x=>x y;",
    ] {
        writeln!(
            script,
            "example : parse false {:?} = none := by rfl",
            source.as_bytes()
        )
        .unwrap();
    }
    for source in [
        "const f=x=>y;",
        "function f(x){const y=z;const z=x;return y;}",
    ] {
        writeln!(
            script,
            "example : translate false {:?} = none := by rfl",
            source.as_bytes()
        )
        .unwrap();
    }
    let output = lean(&script);
    assert!(
        output.status.success(),
        "{} {}",
        String::from_utf8_lossy(&output.stdout),
        String::from_utf8_lossy(&output.stderr)
    );
}

#[test]
fn lean_and_oxc_agree_on_every_binary_bitwise_precedence_pair() {
    let operators = ["&", "^", "|"];
    let mut script = String::new();
    for (i, first) in operators.iter().enumerate() {
        for (j, second) in operators.iter().enumerate() {
            let term = format!("~x{first}y{second}z");
            let source = format!("const f=(x,y,z)=>(({term})&x)|(({term})^x);");
            let candidate = format!("const g=(x,y,z)=>({term})|x;");
            let obligation = build(&source, &candidate, &[Domain::Number; 3])
                .unwrap()
                .lean_obligation()
                .unwrap();
            let (model, proof) = obligation
                .split_once("namespace Parity.Certificate")
                .unwrap();
            if script.is_empty() {
                script.push_str(model);
            }
            let namespace = format!("Precedence{i}{j}");
            writeln!(
                script,
                "namespace {namespace}{}",
                proof.replace("end Parity.Certificate", &format!("end {namespace}"))
            )
            .unwrap();
        }
    }
    let output = lean(&script);
    let text = String::from_utf8_lossy(&output.stdout);
    assert!(
        output.status.success(),
        "{text} {}",
        String::from_utf8_lossy(&output.stderr)
    );
    assert_eq!(text.matches(".checked' depends on axioms").count(), 9);
}

#[test]
fn output_encoding_matches_rust_v8_and_javascriptcore_across_sign_and_exponent_boundaries() {
    let mut words = vec![i32::MIN, i32::MIN + 1, i32::MAX, 0];
    for power in 0..31 {
        let magnitude = 1_i32 << power;
        for n in [magnitude - 1, magnitude, magnitude + 1] {
            words.extend([n, -n]);
        }
    }
    words.sort_unstable();
    words.dedup();
    let javascript = format!(
        "const d=new DataView(new ArrayBuffer(8));console.log(JSON.stringify({words:?}.map(x=>{{d.setFloat64(0,x|0);return d.getBigUint64(0).toString(16);}})));"
    );
    let mut script = number_model().to_owned();
    script.push_str(parity_core::output_model());
    script.push_str("\nopen Parity.Output Parity.NumberModel\nset_option maxRecDepth 8192\n");
    let mut expected = Vec::new();
    for word in words {
        let bits = f64::from(word).to_bits();
        expected.push(format!("{bits:x}"));
        writeln!(
            script,
            "example : (encode (BitVec.ofInt 32 ({word}))).toNat = {bits} := by decide"
        )
        .unwrap();
    }
    for engine in ["node", "bun"] {
        let run = Command::new("timeout")
            .args(["5", engine, "-e", &javascript])
            .output()
            .unwrap();
        assert!(
            run.status.success(),
            "{engine}: {}",
            String::from_utf8_lossy(&run.stderr)
        );
        let results: Vec<String> = serde_json::from_slice(&run.stdout).unwrap();
        assert_eq!(results, expected, "{engine}");
    }
    for (word, bits) in [
        (0, (-0.0_f64).to_bits()),
        (0, f64::INFINITY.to_bits()),
        (0, f64::NAN.to_bits()),
        (0, 1),
        (1, 1.5_f64.to_bits()),
        (1, 4_294_967_297_f64.to_bits()),
    ] {
        writeln!(script, "example : ¬ exactInt32 (BitVec.ofNat 32 {word}) (decode (BitVec.ofNat 64 {bits})) := by\n  intro h\n  have := unique_bits _ _ h\n  revert this\n  decide").unwrap();
    }
    let output = lean(&script);
    assert!(
        output.status.success(),
        "{} {}",
        String::from_utf8_lossy(&output.stdout),
        String::from_utf8_lossy(&output.stderr)
    );
}

#[test]
fn wrong_zero_sign_is_rejected_even_when_the_source_theorem_holds() {
    let certificate = build(
        "const f=(a,b)=>(a&b)|(a^b);",
        "const g=(x,y)=>x|y;",
        &[Domain::Number; 2],
    )
    .unwrap();
    let script = certificate.lean_obligation().unwrap();
    let mutated = script.replace(
        "if n = 0 then 0 else",
        "if n = 0 then 0x8000000000000000 else",
    );
    assert_ne!(mutated, script);
    let output = lean(&mutated);
    let text = String::from_utf8_lossy(&output.stdout);
    assert_eq!(output.status.code(), Some(1), "{text}");
    assert!(text.contains("'Parity.Certificate.checked' depends on axioms: [propext, Classical.choice, Quot.sound]"), "{text}");
    assert!(
        text.lines()
            .any(|line| line.contains("Parity.Certificate.checkedOutput")
                && line.contains("sorryAx")),
        "{text}"
    );
}

#[test]
fn mixed_languages_and_all_new_rules_share_one_checked_library() {
    let mut certificates = Vec::new();
    for (before, after) in [
        ("~(x&y)", "~x|~y"),
        ("~(x|y)", "~x&~y"),
        ("~(x^y)", "~x^y"),
        ("(x&y)|(x&z)", "x&(y|z)"),
    ] {
        let a = format!("const f=(x,y,z)=>{before};");
        let b = format!("const g=(x,y,z)=>{after};");
        certificates.push(build(&a, &b, &[Domain::Number; 3]).unwrap());
    }
    for (before, after) in [
        ("a&&b||c?d:!d", "(c||b&&a)?d:!d"),
        ("a?b:c?d:false", "a&&b||!a&&c&&d"),
        ("!(a||b)", "!a&&!b"),
        ("true", "a||!a"),
    ] {
        certificates.push(Certificate::build(
            &format!("function f(a:boolean,b:boolean,c:boolean,d:boolean):boolean{{const t:boolean={before};return t;}}"),
            &format!("const g=(a,b,c,d)=>{after};"),
            [parity_core::Language::TypeScript,parity_core::Language::JavaScript],
            &[Domain::Boolean;4],
        ).unwrap());
    }
    let script = Certificate::lean_batch(&certificates).unwrap();
    assert_eq!(script.matches("namespace Parity.Boolean").count(), 1);
    let output = lean(&script);
    let text = String::from_utf8_lossy(&output.stdout);
    assert!(
        output.status.success(),
        "{text} {}",
        String::from_utf8_lossy(&output.stderr)
    );
    assert_eq!(text.matches(".checked' depends on axioms").count(), 8);
    assert!(!text.contains("sorry"));
    certificates.push(certificates[0].clone());
    assert!(Certificate::lean_batch(&certificates).is_err());
    assert!(Certificate::lean_batch(&[]).is_err());
}

#[test]
fn boolean_kernel_rejects_wrong_branch_despite_consistent_source_and_ir() {
    let source = "const g=(x,y)=>x?y:false;";
    let certificate = build("const f=(a,b)=>a&&b;", source, &[Domain::Boolean; 2]).unwrap();
    let script = certificate.lean_obligation().unwrap();
    let changed = script
        .replace(
            &format!("{:?}", source.as_bytes()),
            &format!("{:?}", b"const g=(x,y)=>x?y:true;"),
        )
        .replace(
            "def candidate : Expr := (.branch (.input 0) (.input 1) (.lit false))",
            "def candidate : Expr := (.branch (.input 0) (.input 1) (.lit true))",
        );
    let output = lean(&changed);
    let text = String::from_utf8_lossy(&output.stdout);
    assert_eq!(output.status.code(), Some(1), "{text}");
    assert!(
        text.contains("'Parity.Certificate.candidateTranslation' depends on axioms: [propext]"),
        "{text}"
    );
    assert!(
        text.lines()
            .any(|line| line.contains("Parity.Certificate.checkedIR") && line.contains("sorryAx")),
        "{text}"
    );
}

#[test]
fn guarded_proofs_cover_every_arity_and_both_orientations() {
    let certificates = [
        build(
            "const f=(a,b)=>a?~b:b;",
            "const g=(x,y)=>!x?y:~y;",
            &[Domain::Boolean, Domain::Number],
        ),
        build(
            "const f=(a:boolean,b:number,c:number):number=>!a?c:b;",
            "const g=(x,y,z)=>x?y:z;",
            &[Domain::Boolean, Domain::Number, Domain::Number],
        ),
        build(
            "const f=(a,b,c,d)=>a?b&c:~(b^d);",
            "const g=(flag,x,y,z)=>!flag?~(x^z):x&y;",
            &[
                Domain::Boolean,
                Domain::Number,
                Domain::Number,
                Domain::Number,
            ],
        ),
    ]
    .map(Result::unwrap);
    let script = Certificate::lean_batch(&certificates).unwrap();
    let output = lean(&script);
    let text = String::from_utf8_lossy(&output.stdout);
    assert!(
        output.status.success(),
        "{text} {}",
        String::from_utf8_lossy(&output.stderr)
    );
    assert_eq!(
        text.matches(".checked' depends on axioms: [propext, Quot.sound]")
            .count(),
        3
    );
    assert!(!text.contains("sorry"));
    assert!(!script.contains("namespace Parity.Output"));
}

#[test]
fn guarded_kernel_rejects_a_consistently_mistransformed_arm() {
    let source = "const g=(b,n,m)=>!b?m:n;";
    let cert = build(
        "const f=(a,x,y)=>a?x:y;",
        source,
        &[Domain::Boolean, Domain::Number, Domain::Number],
    )
    .unwrap();
    let script = cert
        .lean_obligation()
        .unwrap()
        .replace(
            &format!("{:?}", source.as_bytes()),
            &format!("{:?}", b"const g=(b,n,m)=>!b?n:n;"),
        )
        .replace(
            "⟨true, (.input 2), (.input 1)⟩",
            "⟨true, (.input 1), (.input 1)⟩",
        );
    let output = lean(&script);
    let text = String::from_utf8_lossy(&output.stdout);
    assert_eq!(output.status.code(), Some(1), "{text}");
    assert!(
        text.contains("'Parity.Certificate.candidateTranslation' depends on axioms: [propext]"),
        "{text}"
    );
    assert!(
        text.lines()
            .any(|line| line.contains("Parity.Certificate.checkedIR") && line.contains("sorryAx")),
        "{text}"
    );
}

#[test]
fn primitive_proofs_preserve_raw_tags_and_coerce_only_bitwise_operands() {
    let mut certificates = Vec::new();
    for (before, after) in [
        ("~(x&y)", "~x|~y"),
        ("~(x|y)", "~x&~y"),
        ("~(x^y)", "~x^y"),
        ("(x&y)|(x&z)", "x&(y|z)"),
        ("(x&y)|(x^y)", "x|y"),
        ("x?y:z", "!x?z:y"),
        ("!x?~y:z&y", "x?z&y:~y"),
    ] {
        certificates.push(
            build(
                &format!("const f=(x,y,z)=>{before};"),
                &format!("const g=(x,y,z)=>{after};"),
                &[Domain::Modeled; 3],
            )
            .unwrap(),
        );
    }
    let mut script = Certificate::lean_batch(&certificates).unwrap();
    script.push_str(
        r"
open Parity.Primitive
example : numeric .undefined = .nan := rfl
example : numeric .null = .finite false 0 0 := rfl
example : truth (.number .nan) = false := rfl
example : truth (.number (.finite true 0 (-1074))) = false := rfl
example : truth (.number (.infinity true)) = true := rfl
example : evaluate (fun _ => .boolean true) (.input 0) = .boolean true := rfl
example : evaluate (fun _ => .null) (.input 0) = .null := rfl
example : evaluate (fun _ => .undefined) (.input 0) = .undefined := rfl
example : evaluate (fun _ => .boolean true) (.or (.input 0) (.input 0)) =
    .number (Parity.NumberModel.ofInt32 1) := rfl
",
    );
    let out = lean(&script);
    let text = String::from_utf8_lossy(&out.stdout);
    assert!(
        out.status.success(),
        "{text} {}",
        String::from_utf8_lossy(&out.stderr)
    );
    assert_eq!(
        text.matches(".checkedModeled' depends on axioms").count(),
        7
    );
    assert!(!text.contains("sorry"));
}
