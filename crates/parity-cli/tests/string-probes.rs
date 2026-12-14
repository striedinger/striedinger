use serde_json::{Value, json};
use std::{fmt::Write, fs, process::Command};
use tempfile::tempdir;

fn check(cases: &[(&str, &str, &str)], code: i32) -> Value {
    let dir = tempdir().unwrap();
    for (i, folder) in ["a", "b"].iter().enumerate() {
        let path = dir.path().join(folder);
        fs::create_dir(&path).unwrap();
        for &(file, original, candidate) in cases {
            fs::write(path.join(file), [original, candidate][i]).unwrap();
        }
    }
    let output = Command::new(env!("CARGO_BIN_EXE_parity"))
        .args(["emission", "--runtime", "a", "b"])
        .current_dir(dir.path())
        .output()
        .unwrap();
    let report: Value = serde_json::from_slice(&output.stdout).unwrap();
    assert_eq!(output.status.code(), Some(code), "{report}");
    report
}

fn compare(cases: &[(&str, &str, &str)]) -> Value {
    check(cases, 2)
}

fn different(cases: &[(&str, &str, &str)]) -> Value {
    let report = check(cases, 1);
    assert_eq!(report["status"], "NOT_EQUIVALENT");
    assert_eq!(report["evidence_kind"], "runtime_string_replay");
    assert_eq!(report["coverage"]["different"], cases.len());
    assert_eq!(report["coverage"]["unresolved"], 0);
    assert_eq!(
        report["string_replay"]["confirmed_exports"],
        report["string_probes"]["different_exports"]
    );
    for row in report["changes"].as_array().unwrap() {
        assert_eq!(row["method"], "string_replay");
        let file = &report["string_probes"]["files"]
            [usize::try_from(row["replay"]["file"].as_u64().unwrap()).unwrap()];
        assert_eq!(file["emitted_sha256"], row["emitted_sha256"]);
        assert_eq!(file["runtime_path"], row["runtime_path"]);
    }
    report
}

fn entry<'a>(report: &'a Value, name: &str) -> &'a Value {
    report["string_probes"]["files"]
        .as_array()
        .expect("files")
        .iter()
        .flat_map(|f| f["entries"].as_array().expect("entries"))
        .find(|e| e["name"] == name)
        .unwrap_or_else(|| panic!("missing {name}: {report}"))
}

#[test]
fn unicode_case_folding_is_observed_through_guards_and_helpers() {
    let before = r#"
        const numberPattern = /^\d+$/;
        function kind(text) { return /^false$/i.test(text.trim()) ? false : text; }
        export function infer(text:string) {
            if (numberPattern.test(text)) return unknown(text);
            return kind(text);
        }
        export function classify(text:string) {
            const trimmed = text.trim();
            if (trimmed === "" || numberPattern.test(trimmed)) return null;
            if (/^(?:true|false)$/i.test(trimmed)) return "boolean";
            return "string";
        }
        export function key(x:string) { return /^key$/i.test(x); }
        export function point(x:string) { return /^.$/.test(x); }
    "#;
    let after = before
        .replace("/i.test", "/iu.test")
        .replace("/^.$/", "/^.$/u");
    let r = different(&[("cell.ts", before, &after)]);
    assert_eq!(r["string_probes"]["different_exports"], 4, "{r}");
    let infer = entry(&r, "infer");
    assert!(infer["skipped"].as_u64().unwrap() > 0);
    let witness = &infer["counterexamples"][0];
    assert_eq!(
        witness["inputs"][0],
        json!({"kind":"string","payload":"fal\u{017f}e"})
    );
    assert_eq!(witness["original"], witness["inputs"][0]);
    assert_eq!(
        witness["candidate"],
        json!({"kind":"boolean","payload":false})
    );
    assert_eq!(
        entry(&r, "classify")["counterexamples"][0]["candidate"]["payload"],
        "boolean"
    );
    assert_eq!(
        entry(&r, "key")["counterexamples"][0]["inputs"][0]["payload"],
        "\u{212a}ey"
    );
    assert_eq!(
        entry(&r, "point")["counterexamples"][0]["inputs"][0]["payload"],
        "😀"
    );
}

#[test]
fn unsupported_paths_and_shadowed_calls_never_manufacture_witnesses() {
    let before = r#"
        const pattern = /^s$/i;
        function helper(s) {return pattern.test(s)}
        export function hidden(s) {const helper = s; return helper(s)}
        export function unreachable(s) {return false && pattern.test(s)}
        export function recursive(s) {return recursive(s)}
        export function guard(s) {if (s === "ſ") throw s; return pattern.test(s)}
        export function shadow(s) {const pattern = s;return pattern.test(s)}
        export function number(s) {const Number = s; return Number.isNaN(s) || pattern.test(s)}
        export function effect(s) {if (s === "ſ") external(); return pattern.test(s)}
        export function global(s) {return /^s$/ig.test(s)}
        export function temporal(s) {return unbound || pattern.test(s);const unbound = false}
    "#;
    let guarded = before.replace("/i;", "/iu;");
    let reached = check(&[("guards.js", before, &guarded)], 1);
    assert_eq!(reached["changes"][0]["method"], "regexp_get_replay");
    let witness = &reached["changes"][0]["replay"];
    assert_eq!(witness["export"], "effect");
    assert_eq!(witness["inputs"], json!(["a"]));
    assert_eq!(witness["escaped_unicode"], json!([false, true]));
    assert_eq!(reached["string_probes"]["different_exports"], 0);
    let stopped = before.replace(r#"s === "ſ""#, r#"s === "ſ" || s === "a""#);
    let changed = stopped.replace("/i;", "/iu;");
    let blocked = compare(&[("guards.js", &stopped, &changed)]);
    assert!(blocked.get("regexp_get_replay").is_none());
    assert_eq!(blocked["coverage"]["different"], 0);
    assert!(blocked.get("dispatch_replay").is_none());
    let after = guarded.replace("/ig.", "/igu.");
    let r = check(&[("guards.js", before, &after)], 1);
    assert_eq!(r["changes"][0]["method"], "dispatch_replay");
    assert_eq!(r["changes"][0]["replay"]["mode"], "exec_override");
    assert_eq!(r["changes"][0]["replay"]["export"], "global");
    assert_eq!(r["string_probes"]["different_exports"], 0, "{r}");
    for name in [
        "hidden",
        "recursive",
        "shadow",
        "number",
        "global",
        "temporal",
    ] {
        assert_eq!(entry(&r, name)["status"], "UNSUPPORTED", "{name}");
    }
    for name in ["unreachable", "guard", "effect"] {
        assert_eq!(entry(&r, name)["status"], "TESTED_ONLY", "{name}");
        assert_eq!(entry(&r, name)["counterexamples"], json!([]));
    }
}

#[test]
fn rejects_unmodeled_initialization_and_reports_malformed_regexes() {
    let before = "export function f(s){return /^s$/i.test(s)}";
    let after = before.replace("/i.", "/iu.");
    let loaded = format!("import 'unknown'; {after}");
    let throwing = format!("throw 0; {after}");
    let result = compare(&[("a.js", before, &loaded), ("b.js", before, &throwing)]);
    assert_eq!(result["string_probes"]["files"], json!([]));
    let invalid = compare(&[(
        "invalid.js",
        before,
        "export function f(s){return /(/.test(s)}",
    )]);
    assert_eq!(invalid["status"], "INCONCLUSIVE", "{invalid}");
    assert!(invalid.get("coverage").is_none());
}

#[test]
fn fallthrough_and_empty_returns_preserve_undefined_and_null() {
    let old = r"
        export function empty(s){if(/^s$/i.test(s)) return; return null}
        export function fall(s){if(/^s$/i.test(s)) return Number.NaN}
        export function direct(s){return /^s$/i.test(s) ? undefined : false}
        export function shadow(s){const undefined = false;return /^s$/i.test(s) ? undefined : false}
    ";
    let new = old.replace("/i.test", "/iu.test");
    let r = different(&[("nullable.js", old, &new)]);
    assert_eq!(r["string_probes"]["different_exports"], 3);
    let empty = &entry(&r, "empty")["counterexamples"][0];
    assert_eq!(empty["original"], json!({"kind":"null"}));
    assert_eq!(empty["candidate"], json!({"kind":"undefined"}));
    let fall = &entry(&r, "fall")["counterexamples"][0];
    assert_eq!(fall["original"], json!({"kind":"undefined"}));
    assert_eq!(
        fall["candidate"],
        json!({"kind":"number","payload":"7ff8000000000000"})
    );
    assert_eq!(entry(&r, "shadow")["status"], "TESTED_ONLY");
}

#[test]
fn synthesizes_scheme_inputs_and_replays_interpolated_fallbacks() {
    let before = r"
        export function normalize(url:string){
            const t = url.trim();
            if (!t || /^[a-z][a-z\d+.-]*:/i.test(t)) return t;
            return `https://${t}`;
        }
    ";
    let after = before.replace("/i.test", "/iu.test");
    let r = different(&[
        ("links.ts", before, &after),
        (
            "other.ts",
            r"export function removed(s){return /^ba[rs]{2}:/i.test(s)}",
            "export function removed(s){return false}",
        ),
    ]);
    assert_eq!(r["string_probes"]["different_exports"], 2, "{r}");
    let w = &entry(&r, "normalize")["counterexamples"][0];
    assert_eq!(w["inputs"][0]["payload"], "ſ:");
    assert_eq!(w["original"]["payload"], "https://ſ:");
    assert_eq!(w["candidate"], w["inputs"][0]);
    assert_eq!(
        entry(&r, "removed")["counterexamples"][0]["original"]["payload"],
        true
    );
}

#[test]
fn cooked_templates_and_string_concatenation_preserve_primitive_conversion() {
    let before = r"
        export function stable(x){return `prefix:${x}`}
        export function text(String){return `\u{1F600}\n${true}${null}${undefined}${Number.NaN}${`[${String}]`}`}
        export function lazy(x){return `${false && effect()}`}
    ";
    let after = r"
        export function stable(x){return 'prefix:' + x}
        export function text(s){return s}
        export function lazy(x){return false + ''}
    ";
    let r = different(&[("template.mts", before, after)]);
    assert_eq!(r["string_probes"]["different_exports"], 1, "{r}");
    let w = &entry(&r, "text")["counterexamples"][0];
    assert_eq!(w["inputs"][0]["payload"], "");
    assert_eq!(w["original"]["payload"], "😀\ntruenullundefinedNaN[]");
    for name in ["stable", "lazy"] {
        assert_eq!(entry(&r, name)["status"], "TESTED_ONLY");
    }
}

#[test]
fn stops_on_effects_tags_nonstring_addition_and_excessive_expansion() {
    let before = format!(
        r"
        export function tagged(x){{return tag`${{x}}`}}
        export function effect(x){{return `${{x}}${{sideEffect()}}`}}
        export function sum(x){{return `${{true + null}}`}}
        export function huge(x){{const a=`{}`;return `${{a}}${{a}}`}}
        export function large(x){{const a=`{}`;return a + a}}
        export function many(x){{return `{}`}}
    ",
        "a".repeat(129),
        "b".repeat(129),
        "${x}".repeat(17)
    );
    let names = ["tagged", "effect", "sum", "huge", "large", "many"];
    let after = names
        .map(|name| format!("export function {name}(s){{return 'changed'}}"))
        .join("\n");
    let r = compare(&[("stop.js", &before, &after)]);
    for name in names {
        assert_eq!(entry(&r, name)["status"], "UNSUPPORTED", "{name}");
        assert_eq!(entry(&r, name)["counterexamples"], json!([]));
    }
}

#[test]
fn fields_follow_helpers_and_short_circuit_guards_without_a_type_contract() {
    let before = r"
        const extensions = /\.(?:png|jpe?g|webp|gif|bmp|avif|svg|ico|tiff?)$/i;
        function allowed(f){ return extensions.test(f.name); }
        export function image(x:unknown){
            const file=x;
            return file.type.startsWith('image/') || allowed(file);
        }
        export function unrelated(x:unknown){return x.title.includes('abc')}
        export function plain(s:string){return s.endsWith('png')}
    ";
    let after = before.replace("/i;", "/iu;");
    let r = different(&[("filter.ts", before, &after)]);
    assert_eq!(
        r["string_probes"]["schema_version"],
        "parity.string-probes.v2"
    );
    assert_eq!(r["string_probes"]["different_exports"], 1, "{r}");
    let image = entry(&r, "image");
    assert_eq!(image["records"]["fields"], json!(["name", "type"]));
    assert!(image["records"]["attempted"].as_u64().unwrap() > 0);
    let w = &image["counterexamples"][0];
    assert_eq!(
        w["inputs"][0],
        json!({"kind":"string_record","payload":{"type":"","name":".ſvg"}})
    );
    assert_eq!(w["original"], json!({"kind":"boolean","payload":false}));
    assert_eq!(w["candidate"], json!({"kind":"boolean","payload":true}));
    assert_eq!(
        entry(&r, "unrelated")["records"]["fields"],
        json!(["title"])
    );
    assert_eq!(
        entry(&r, "plain")["records"],
        json!({"fields":[],"attempted":0})
    );
}

#[test]
fn record_reads_are_own_data_only_and_record_values_never_become_primitive_witnesses() {
    let before = r"
        export function __proto__(r){return r.__proto__.includes('abc')}
        export function special(r){return r.constructor.endsWith('abc')}
        export function itself(r){return r.x && r}
        export function direct(r){return r.x ? r : r}
        export function template(r){return `${r.x}${r}`}
        export function concat(r){return r.x + r}
        export function nested(r){return r.x.y.startsWith('abc')}
        export function computed(r){return r['x'].includes('abc')}
        export function mutation(r){r.x='changed';return r.x}
        export function argumentsStop(r){return r.x.startsWith('abc',sideEffect())}
        export function receiver(r){return r.x && r.includes('abc')}
        export function limit(r){return r.a || r.b || r.c || r.d || r.e.startsWith('abc')}
    ";
    let after = before
        .replace("'abc'", "'def'")
        .replace("return r.x && r}", "return r.x && false}")
        .replace("return r.x ? r : r", "return false")
        .replace("`${r.x}${r}`", "false")
        .replace("r.x + r", "false");
    let r = different(&[("records.js", before, &after)]);
    assert_eq!(r["string_probes"]["different_exports"], 3, "{r}");
    for (name, key) in [
        ("__proto__", "__proto__"),
        ("special", "constructor"),
        ("computed", "x"),
    ] {
        let w = &entry(&r, name)["counterexamples"][0];
        assert_eq!(w["inputs"][0]["payload"][key], "abc");
        assert_eq!(w["original"]["payload"], true);
        assert_eq!(w["candidate"]["payload"], false);
    }
    for name in [
        "direct",
        "template",
        "concat",
        "nested",
        "mutation",
        "argumentsStop",
        "limit",
    ] {
        assert_eq!(entry(&r, name)["status"], "UNSUPPORTED", "{name}");
    }
    for name in ["itself", "receiver"] {
        assert_eq!(entry(&r, name)["status"], "TESTED_ONLY", "{name}");
        assert!(entry(&r, name)["skipped"].as_u64().unwrap() > 0);
    }
    assert_eq!(entry(&r, "limit")["records"]["attempted"], 0);
}

#[cfg(unix)]
#[test]
fn missing_or_timed_out_engine_preserves_only_the_probe() {
    use std::os::unix::fs::PermissionsExt;
    let dir = tempdir().unwrap();
    let root = dir.path();
    for (name, flags) in [("a", "i"), ("b", "iu")] {
        fs::create_dir(root.join(name)).unwrap();
        fs::write(
            root.join(name).join("f.js"),
            format!("export function f(x){{return /^s$/{flags}.test(x)}}"),
        )
        .unwrap();
    }
    let node = root.join("node");
    let path = std::env::var("PATH").unwrap();
    for (code, expected) in [(127, "INCONCLUSIVE"), (124, "TIMEOUT")] {
        fs::write(
            &node,
            format!(
                r#"#!/bin/sh
for arg in "$@"; do
  if [ "$arg" = "--input-type=module-typescript" ]; then cat >/dev/null; exit {code}; fi
done
PATH="${{PATH#*:}}" exec node "$@"
"#
            ),
        )
        .unwrap();
        fs::set_permissions(&node, fs::Permissions::from_mode(0o700)).unwrap();
        let output = Command::new(env!("CARGO_BIN_EXE_parity"))
            .current_dir(root)
            .env("PATH", format!("{}:{path}", root.display()))
            .args(["emission", "--runtime", "a", "b"])
            .output()
            .unwrap();
        let report: Value = serde_json::from_slice(&output.stdout).unwrap();
        assert_eq!(output.status.code(), Some(2));
        assert_eq!(report["string_probes"]["different_exports"], 1, "{report}");
        assert_eq!(report["string_replay"]["status"], expected);
        assert_eq!(report["coverage"]["unresolved"], 1);
        assert_eq!(report["coverage"]["different"], 0);
    }
}

#[test]
fn optional_chains_end_at_parentheses_and_coalescing_is_lazy() {
    let source = r"
        const p = /^(?<word>a)$/;
        function group(m){return m?.groups.word}
        export function direct(x){return group(p.exec(x)) ?? 'empty'}
        export function parens(x){return (p.exec(x)?.groups).word ?? 'empty'}
        export function skipped(x){return /()/.exec(x)?.[1] ?? sideEffect()}
        export function reached(x){return /()/.exec(x)?.[1] || sideEffect()}
        export function masked(x){return /(a)?/.exec(x)?.[1] ?? ''}
        export function identity(x){const a=p.exec(x);return a !== null && a === p.exec(x)}
        export function reused(x){const a=p.exec(x);return a !== null && a === a}
    ";
    let changed = source
        .replace("'empty'", "'none'")
        .replace("?? sideEffect()", "|| 'missing'")
        .replace("|| sideEffect()", "?? 'missing'")
        .replace("(a)?", "(a?)")
        .replace("a !== null && a === p.exec(x)", "false")
        .replace("a !== null && a === a", "false");
    let report = different(&[("chains.mjs", source, &changed)]);
    assert_eq!(report["string_replay"]["confirmed_exports"], 3);
    for (name, input, original, candidate) in [
        ("direct", "", "empty", "none"),
        ("skipped", "", "", "missing"),
    ] {
        let example = &entry(&report, name)["counterexamples"][0];
        assert_eq!(example["inputs"][0]["payload"], input);
        assert_eq!(example["original"]["payload"], original);
        assert_eq!(example["candidate"]["payload"], candidate);
    }
    let reused = &entry(&report, "reused")["counterexamples"][0];
    assert_eq!(reused["inputs"][0]["payload"], "a");
    assert_eq!(reused["original"]["payload"], true);
    assert_eq!(reused["candidate"]["payload"], false);
    for name in ["masked", "parens", "identity"] {
        assert_eq!(entry(&report, name)["status"], "TESTED_ONLY");
    }
    assert!(entry(&report, "parens")["skipped"].as_u64().unwrap() > 0);
    assert_eq!(entry(&report, "reached")["status"], "UNSUPPORTED");
}

#[test]
fn rejects_unknown_reads_stateful_expressions_and_unencodable_results() {
    let cases = [
        "/(?:)/.exec(x)?.[1] ?? 'missing'",
        "/(?:)/.exec(x)?.constructor",
        "/(?:)/.exec(x)?.[read()]",
        "/(?:)/.exec(x)?.[x]",
        "/a/g.exec(x)?.[0]",
        "/a/y.exec(x)?.[0]",
        "/a/.exec(x)?.index ?? 1",
        "/(?:)/.exec(x)?.length",
        "/(?:)/.exec(x)?.groups.word",
        "x?.get()",
        "(null?.a).b",
        "/a/.exec(x)?.[65536]",
    ];
    let mut a = String::new();
    let mut b = String::new();
    for (i, expr) in cases.iter().enumerate() {
        writeln!(a, "export function f{i}(x){{return {expr}}}").unwrap();
        writeln!(b, "export function f{i}(x){{return 'changed'}}").unwrap();
    }
    let report = compare(&[("closed.mjs", &a, &b)]);
    for (i, expr) in cases.iter().enumerate() {
        assert_eq!(
            entry(&report, &format!("f{i}"))["status"],
            "UNSUPPORTED",
            "{expr}"
        );
    }
}
