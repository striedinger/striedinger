use parity_core::stderr_pair;

const WARN: &str = r#"console.warn(JSON.stringify({ event: "☃", ...value }));"#;
const WRITE: &str = r#"process.stderr.write(`${JSON.stringify({ event: "☃", ...value })}\n`);"#;

fn compare(left: &str, right: &str) -> bool {
    stderr_pair([left, right]).is_ok_and(|v| v.is_some())
}

#[test]
fn compare_exact_statements_with_one_standalone_comment() {
    let a = format!("export function log(value) {{\n  // old log\n  {WARN}\n}}");
    let b = format!("export function log(value) {{\n  {WRITE}\n}}");
    assert!(compare(&a, &b));
    assert!(compare(&b, &a));
    assert!(compare(WARN, WRITE));
    assert!(compare(
        &format!("if(ok) {WARN}"),
        &format!("if(ok) {WRITE}")
    ));
    assert!(!compare(&a, &a));
    assert!(!compare(&a, &b.replace("log(", "other(")));
    assert!(!compare(&a.replace("// old log", "tick(); // old log"), &b));
    assert!(!compare(&a.replace("// old log", "/* old log */"), &b));
    assert!(!compare(
        &a,
        &b.replace("  process", "  // new log\n  process")
    ));
}

#[test]
fn reject_nonidentical_payloads_and_observed_results() {
    for change in [
        WRITE.replace("value", "other"),
        WRITE.replace("☃", "☀"),
        WRITE.replace(r"\n", ""),
        WRITE.replace(r"\n", r"\r\n"),
        WRITE.replace("`$", "`!$"),
        WRITE.replace("write(", "write?.("),
        WRITE.replace("stderr", "stdout"),
        WRITE.replace("process.", "obj."),
        WRITE.replace("write(", "write(null, "),
        WRITE.replace("JSON.", "JSON?."),
        WRITE.replace("...value", "...value,extra:1"),
        format!("{WRITE} run();"),
    ] {
        assert!(!compare(WARN, &change), "{change}");
    }
    for prefix in ["return ", "await ", "let seen = ", "void ", "yield "] {
        let body = |s| format!("async function* log(){{ {prefix}{s} }}");
        assert!(!compare(&body(WARN), &body(WRITE)));
    }
    for (a, b) in [
        ("console.warn(", "console.error("),
        ("warn(", "warn?.("),
        ("warn(", "warn(a, "),
    ] {
        assert!(!compare(&WARN.replace(a, b), WRITE));
    }
}

#[test]
fn require_unshadowed_globals_one_match_and_valid_strict_esm() {
    for name in ["console", "process", "JSON"] {
        let body = |s| format!("export function log({name}){{ {s} }}");
        assert!(!compare(&body(WARN), &body(WRITE)));
        let body = |s| format!("{{ {s} const {name}=other; }}");
        assert!(!compare(&body(WARN), &body(WRITE)));
    }
    for prefix in ["eval('foo');", WARN, WRITE, "function (", "with (x) "] {
        assert!(!compare(
            &format!("{prefix}{WARN}"),
            &format!("{prefix}{WRITE}")
        ));
    }
    assert!(stderr_pair([&" ".repeat(65537), WARN]).is_err());
}
