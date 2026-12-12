//! Source, IR, model and assumption binding for restricted Lean certificates.
use parity_core::{Certificate, Domain, sha256};
fn build(original: &str, candidate: &str, domains: &[Domain]) -> Result<Certificate, String> {
    Certificate::build(
        original,
        candidate,
        [parity_core::Language::TypeScript; 2],
        domains,
    )
}
const ORIGINAL: &str = "const original=(a:number,b:number)=>(a&b)|(a^b);";
const CANDIDATE: &str = "const candidate=(a:number,b:number)=>a|b;";
fn certificate() -> Certificate {
    build(ORIGINAL, CANDIDATE, &[Domain::Number, Domain::Number]).unwrap()
}
#[test]
fn artifact_identity_and_closed_obligation_are_deterministic() {
    let first = certificate();
    let second = certificate();
    assert_eq!(first, second);
    assert_eq!(first.identity().unwrap(), second.identity().unwrap());
    assert_eq!(
        first.lean_obligation().unwrap(),
        second.lean_obligation().unwrap()
    );
    let serialized = serde_json::to_string(&first).unwrap();
    let roundtrip: Certificate = serde_json::from_str(&serialized).unwrap();
    roundtrip.validate().unwrap();
    assert!(!first.lean_obligation().unwrap().contains(ORIGINAL));
}
#[test]
fn every_identity_and_policy_field_is_revalidated() {
    let valid = certificate();
    let mut tampered = Vec::new();
    let mut artifact = valid.clone();
    artifact.original.text.push(' ');
    tampered.push(artifact);
    let mut artifact = valid.clone();
    artifact.original.sha256 = "0".repeat(64);
    tampered.push(artifact);
    let mut artifact = valid.clone();
    artifact.candidate.text = "const f=(a,b)=>a&b;".into();
    artifact.candidate.sha256 = sha256(artifact.candidate.text.as_bytes());
    tampered.push(artifact);
    let mut artifact = valid.clone();
    artifact.candidate_ir = artifact.original_ir.clone();
    tampered.push(artifact);
    let mut artifact = valid.clone();
    artifact.model = "stale-model".into();
    tampered.push(artifact);
    let mut artifact = valid.clone();
    artifact.model_sha256 = "0".repeat(64);
    tampered.push(artifact);
    let mut artifact = valid.clone();
    artifact.specification_revision = "0".repeat(40);
    tampered.push(artifact);
    let mut artifact = valid.clone();
    artifact.translation_sha256 = "0".repeat(64);
    tampered.push(artifact);
    let mut artifact = valid.clone();
    artifact.rule = "unchecked-rule".into();
    tampered.push(artifact);
    let mut artifact = valid.clone();
    artifact.lean_version = "different".into();
    tampered.push(artifact);
    let mut artifact = valid.clone();
    artifact.domains[0] = Domain::NumberUndefined;
    tampered.push(artifact);
    let mut artifact = valid.clone();
    artifact.format = "v0".into();
    tampered.push(artifact);
    let mut artifact = valid.clone();
    artifact.original_ir =
        parity_core::lower("const f=x=>x;", parity_core::Language::JavaScript, false).unwrap();
    tampered.push(artifact);
    for artifact in tampered {
        assert!(artifact.validate().is_err(), "accepted {artifact:?}");
        assert!(artifact.lean_obligation().is_err());
    }
}
#[test]
fn unknown_fields_are_not_silently_ignored() {
    let artifact = certificate();
    let mut json = serde_json::to_value(artifact).unwrap();
    json["original_ir"]["assume_safe"] = serde_json::json!(true);
    assert!(serde_json::from_value::<Certificate>(json).is_err());
}
#[test]
fn exact_pattern_and_number_domains_are_required() {
    for (original, candidate, domains) in [
        (
            ORIGINAL,
            "const f=(a,b)=>a^b;",
            vec![Domain::Number, Domain::Number],
        ),
        (
            "const f=(a,b)=>(a&b)|(b^a);",
            CANDIDATE,
            vec![Domain::Number, Domain::Number],
        ),
        (ORIGINAL, CANDIDATE, vec![Domain::Boolean, Domain::Boolean]),
        (
            "const f=(a,b)=>(a&b)|(a^b);",
            "const f=(a,b,c)=>a|b;",
            vec![Domain::Number, Domain::Number],
        ),
        (
            "const f=(a,b)=>((a+1)&b)|((a+1)^b);",
            "const f=(a,b)=>(a+1)|b;",
            vec![Domain::Number, Domain::Number],
        ),
    ] {
        assert!(build(original, candidate, &domains).is_err());
    }
}
#[test]
fn alpha_renamed_and_nested_operands_have_exact_ir_obligations() {
    let certificate = build(
        "function original(x,y,z){const p=x&y;return(p&~z)|(p^~z);}",
        "const candidate=(a,b,c)=>(a&b)|~c;",
        &[Domain::Number, Domain::Number, Domain::Number],
    )
    .unwrap();
    let proof = certificate.lean_obligation().unwrap();
    assert!(proof.contains("(.not (.input 2))"));
    assert!(proof.contains("theorem checked"));
}

#[test]
fn proof_depth_budget_preserves_json_replayability() {
    let nested = format!("{}a", "~".repeat(50));
    let original = format!("const f=(a,b)=>(({nested})&b)|(({nested})^b);");
    let candidate = format!("const f=(a,b)=>({nested})|b;");
    assert!(build(&original, &candidate, &[Domain::Number, Domain::Number]).is_err());
    let nested = format!("{}a", "~".repeat(35));
    let original = format!("const f=(a,b)=>(({nested})&b)|(({nested})^b);");
    let candidate = format!("const f=(a,b)=>({nested})|b;");
    let valid = build(&original, &candidate, &[Domain::Number, Domain::Number]).unwrap();
    let bytes = serde_json::to_vec(&valid).unwrap();
    let restored: Certificate = serde_json::from_slice(&bytes).unwrap();
    restored.validate().unwrap();
}

#[test]
fn strict_invalid_source_cannot_acquire_a_lean_certificate() {
    assert!(
        build(
            "const f=(eval,b)=>(eval&b)|(eval^b);",
            "const f=(a,b)=>a|b;",
            &[Domain::Number, Domain::Number]
        )
        .is_err()
    );
}

#[test]
fn proof_inputs_have_a_separate_byte_budget_and_alphabet() {
    let domains = [Domain::Number; 2];
    let padded = format!("{ORIGINAL:512}");
    assert!(build(&padded, CANDIDATE, &domains).is_ok());
    assert!(build(&format!("{padded} "), CANDIDATE, &domains).is_err());
    assert!(build(ORIGINAL, &format!("{CANDIDATE} // note"), &domains).is_err());
}

#[test]
fn boolean_proof_preflight_rejects_wrong_tables_and_implicit_coercions() {
    for (original, candidate, domains) in [
        ("x&&y", "x||y", [Domain::Boolean; 2]),
        ("x?y:false", "y", [Domain::Boolean; 2]),
        ("a", "a", [Domain::Boolean; 2]),
        ("x&y", "x&&y", [Domain::Boolean; 2]),
        ("x&&y", "x?y:false", [Domain::Boolean, Domain::Number]),
        ("x||y", "x?true:y", [Domain::Number; 2]),
        ("!x", "!x", [Domain::NumberUndefined; 2]),
        ("~(x|y)", "~x|~y", [Domain::Number; 2]),
        ("~(x^y)", "~x^~y", [Domain::Number; 2]),
        ("(x&y)|(y&x)", "x&(y|x)", [Domain::Number; 2]),
    ] {
        assert!(
            build(
                &format!("const f=(x,y)=>{original};"),
                &format!("const g=(x,y)=>{candidate};"),
                &domains
            )
            .is_err()
        );
    }
}

#[test]
fn expanded_boolean_locals_trigger_the_aggregate_script_budget() {
    use std::fmt::Write;
    let mut source = "function f(x0){".to_owned();
    for i in 0..11 {
        write!(source, "const x{}=x{i}&&x{i};", i + 1).unwrap();
    }
    source.push_str("return x11;}");
    let cert = build(&source, &source, &[Domain::Boolean]).unwrap();
    let group = vec![cert; parity_core::MAX_PROOF_BATCH];
    assert!(
        Certificate::lean_batch(&group)
            .unwrap_err()
            .contains("byte budget")
    );
}

#[test]
fn guarded_swaps_require_the_declared_guard_and_two_numeric_branches() {
    use Domain::{Boolean, Number, NumberUndefined};
    let domains = [Boolean, Number, Number];
    let before = "const f=(flag,x,y)=>flag?x:y;";
    let after = "const g=(b,n,m)=>!b?m:n;";
    let mut cert = build(before, after, &domains).unwrap();
    assert!(cert.is_guarded());
    assert!(!cert.is_bitwise() && !cert.is_boolean());
    cert.domains.swap(0, 1);
    assert!(cert.validate().is_err());
    for invalid in [
        [Number; 3],
        [Number, Boolean, Number],
        [Boolean, Boolean, Number],
        [Boolean, Number, NumberUndefined],
    ] {
        assert!(build(before, after, &invalid).is_err());
    }
    for (left, right) in [
        ("flag?x:y", "!flag?x:y"),
        ("flag?x:y", "flag?y:x"),
        ("x?x:y", "!x?y:x"),
        ("flag?flag:y", "!flag?y:flag"),
        ("flag?x&flag:y", "!flag?y:x&flag"),
        ("flag?x+y:y", "!flag?y:x+y"),
        ("flag?x:null", "!flag?null:x"),
        ("flag?x:~y", "!flag?y:x"),
    ] {
        assert!(
            build(
                &format!("const f=(flag,x,y)=>{left};"),
                &format!("const g=(flag,x,y)=>{right};"),
                &domains
            )
            .is_err(),
            "{left} and {right}"
        );
    }
}

#[test]
fn primitive_and_narrow_certificates_cannot_be_interchanged() {
    let mut narrow = certificate();
    let mut full = build(ORIGINAL, CANDIDATE, &[Domain::Modeled; 2]).unwrap();
    assert_ne!(full.identity().unwrap(), narrow.identity().unwrap());
    std::mem::swap(&mut full.domains, &mut narrow.domains);
    assert!(full.validate().is_err());
    assert!(narrow.validate().is_err());
    assert!(
        build(
            "const f=(x,y)=>x?y:false;",
            "const g=(a,b)=>a&&b;",
            &[Domain::Modeled; 2]
        )
        .is_err()
    );
}
