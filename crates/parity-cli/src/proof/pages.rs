use super::{Json, audit, json, pinned_lean, read_bounded, run_lean, sha256, write_new};
use std::{fmt::Write, time::Instant};

pub(crate) const MODEL: &str = include_str!("../../../parity-core/proofs/QueryPage.lean");
const LIMIT: usize = 262_144;

fn number(v: &Json) -> u64 {
    v.as_u64().expect("query page unsigned index")
}

fn node(out: &mut String, tree: &Json) {
    write!(out, ".element {} [", number(&tree["tag"])).expect("write tag");
    for (index, (key, value)) in tree["props"]
        .as_object()
        .expect("static props")
        .iter()
        .enumerate()
    {
        if index > 0 {
            out.push_str(", ");
        }
        write!(out, "({:?}, ", key.as_bytes()).expect("write key");
        if value.is_null() {
            out.push_str("none)");
        } else {
            write!(out, "some {})", number(value)).expect("write symbol");
        }
    }
    out.push_str("] [");
    for (index, child) in tree["children"]
        .as_array()
        .expect("page children")
        .iter()
        .enumerate()
    {
        if index > 0 {
            out.push_str(", ");
        }
        node(out, child);
    }
    out.push(']');
}

fn obligation(digest: &str, pages: &[Json]) -> Result<(String, String), String> {
    let mut script = format!("{MODEL}\nnamespace Parity.QueryPage.B{digest}\n");
    let mut expected = String::from("'Parity.QueryPage.verify' does not depend on any axioms\n");
    for (i, page) in pages.iter().enumerate() {
        let path: Vec<_> = page["suspense_path"]
            .as_array()
            .expect("page path")
            .iter()
            .map(number)
            .collect();
        let key = page["query_prop"].as_str().expect("prop name").as_bytes();
        write!(script, "\ndef page{i} : Page := ⟨").expect("write page");
        node(&mut script, &page["tree"]);
        writeln!(
            script,
            ", {path:?}, {}, {}, {key:?}, {}⟩",
            number(&page["suspense_binding"]),
            number(&page["loader_binding"]),
            number(&page["parameter"][0])
        )
        .expect("write page fields");
        writeln!(
            script,
            "theorem checked{i} : Forwards page{i} := verify page{i} rfl\n#print axioms checked{i}"
        )
        .expect("write check");
        writeln!(
            expected,
            "'Parity.QueryPage.B{digest}.checked{i}' does not depend on any axioms"
        )
        .expect("write audit");
        if script.len() > LIMIT {
            return Err("page proof exceeds byte budget".into());
        }
    }
    writeln!(script, "\nend Parity.QueryPage.B{digest}").expect("write script");
    if script.len() > LIMIT {
        return Err("page proof exceeds byte budget".into());
    }
    Ok((script, expected))
}

fn bind(args: &[String], report: &mut Json) -> Result<(), String> {
    let mut runtime = Json::Null;
    let options: Vec<_> = std::iter::once("--runtime".to_owned())
        .chain(args.iter().cloned())
        .collect();
    crate::app::emission::compare(&options, &mut runtime, None)?;
    report["application_status"] = runtime["status"].take();
    report["origin"] = runtime["origin"].take();
    if runtime["query_pages"].is_null() {
        report["status"] = json!("UNSUPPORTED");
        return Err("no supported query page links".into());
    }
    for key in ["query_projections", "query_loaders", "query_pages"] {
        if runtime[key]["analysis"]["truncated"] != false {
            return Err(format!("incomplete {key} scan"));
        }
    }
    let mut binding = json!({});
    report["scan_ms"] = runtime["query_projections"]
        .as_object_mut()
        .expect("query report")
        .remove("duration_ms")
        .expect("scan time");
    for key in [
        "parity",
        "compiler",
        "semantic_model",
        "specification_revision",
        "snapshot_sha256",
        "emitted_snapshot_sha256",
        "assumptions",
        "query_projections",
        "query_loaders",
        "query_pages",
    ] {
        binding[key] = runtime[key].take();
    }
    report["binding_sha256"] = json!(sha256(binding.to_string().as_bytes()));
    report["binding"] = binding;
    Ok(())
}

pub(crate) fn run(args: &[String], report: &mut Json) -> Result<(), String> {
    *report = json!({
        "schema_version":"parity.page-proof.v1","status":"INCONCLUSIVE","semantic_model":"query-forwarding-v1",
        "scope":"Only query forwarding in the common returned descriptor tree of each listed page. No proof of page completion, loader behavior, rendering or application equivalence.",
        "input_domain":"Arbitrary values of the listed stable page parameter binding on normal return.",
        "observable_equivalence":"The sole loader child of the selected Suspense descriptor receives exactly the original query value on both sides.",
        "assumptions":["Initialized strict ESM with the recorded bindings, ordinary data props and standard JSX construction preserving explicit own data props and children.","No interfering mutation, exotic props, special component defaults or reflection. Sibling components are opaque tokens."],
        "trusted_computing_base":["Git, filesystem, SHA-256, pinned TypeScript emission and Oxc bindings","Parity page selection, common byte comparison, descriptor and symbol extraction, UTF-8 keys and numeric Lean renderer","Lean 4.36.0 toolchain and kernel"],
        "model_sha256":sha256(MODEL.as_bytes()),
        "resource_budget":{"proof_process_seconds":20,"lean_memory_mb":2048,"proof_bytes":LIMIT,"pages":8}
    });
    let [action, path, rest @ ..] = args else {
        return Err("expected a proof option, artifact path and comparison inputs".into());
    };
    let verify = match action.as_str() {
        "--emit-lean" => false,
        "--check-lean" => true,
        _ => return Err("expected --emit-lean or --check-lean".into()),
    };
    if path.is_empty() {
        return Err("empty page proof path".into());
    }
    bind(rest, report)?;
    let digest = report["binding_sha256"]
        .as_str()
        .expect("page digest")
        .to_owned();
    let pages = report["binding"]["query_pages"]["analysis"]["matches"]
        .as_array()
        .expect("page matches");
    let count = pages.len();
    if count == 0 || count > 8 {
        return Err("expected one to eight page links".into());
    }
    let (script, expected) = obligation(&digest, pages)?;
    if verify && read_bounded(path, LIMIT as u64)? != script {
        return Err("artifact differs from regenerated page proof".into());
    }
    let lean = pinned_lean()?;
    let start = Instant::now();
    let output = run_lean(&script)?;
    report["proof_checking_ms"] = json!(start.elapsed().as_secs_f64() * 1000.);
    if output.status.code() == Some(124) {
        report["status"] = json!("TIMEOUT");
        return Err("Lean page proof exceeded deadline".into());
    }
    audit(&output, &expected)?;
    if !verify {
        write_new(path, script.as_bytes())?;
    }
    report["proof_artifact"] = json!({"path":path,"action":action,"sha256":sha256(script.as_bytes()),"lean":lean,"axioms":[],"theorems":count,"namespace":format!("Parity.QueryPage.B{digest}")});
    report["status"] = json!("PROVEN_EQUIVALENT");
    Ok(())
}
