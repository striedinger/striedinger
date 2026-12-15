use super::{Json, json, links, sha256};
use parity_core::PropLinks;
use std::fmt::Write;

const MODEL: &str = concat!(
    include_str!("../../../parity-core/proofs/DataProps.lean"),
    include_str!("../../../parity-core/proofs/PropLinks.lean"),
    include_str!("../../../parity-core/proofs/Arguments.lean")
);
const SCOPE: &str = "Component binding relocation at listed calls. Only from_bindings sites include config evaluation. No proof of reaching the call, all uses, rendering, modules or application parity.";
const DOMAIN: &str = "Both calls reached. From_bindings starts before config evaluation with corresponding lexical slots and state. Paired_values requires corresponding field results and spread choices.";
const OBS: &str = "Equal bound values, defaults and ordered rest at invocation. From_bindings also preserves abstract state and ordered config entries or the first abrupt completion.";
const ASSUMPTIONS: [&str; 4] = [
    "Standard strict ESM and recorded imports. Corresponding live dependencies, globals and external choices. Shared state transitions for reads, getters, allocation and nested JSX. Exclude engine-specific diagnostic text.",
    "Production React jsx and jsxs pass an ordinary keyless config through. No prototype changes, defaultProps, cloning, mutation, intercepted dispatch or prop substitution before invocation.",
    "Same continuation for unchanged code, with corresponding states and identities. No other use exposes the modified declarations.",
    "Exclude source, locations, stack frames, instrumentation, allocation, timing, resources and weak reachability.",
];
const TRUST: [&str; 3] = [
    "Git, filesystem, SHA-256, pinned TypeScript emission, Oxc AST and bindings",
    "Parity provider relocation, import resolution, expression lowering, finite spread projection, slot and token interning, React and ECMAScript correspondence and Lean renderer",
    "Lean 4.36.0 toolchain and kernel for checked artifacts only",
];

fn context() -> Json {
    json!({"scope": SCOPE, "input_domain": DOMAIN, "observable_equivalence": OBS,
        "assumptions": ASSUMPTIONS, "trusted_computing_base": TRUST,
        "model_sha256": sha256(MODEL.as_bytes())})
}

pub(crate) fn analysis(checks: &PropLinks, ms: f64) -> Json {
    let mut r = context();
    r["schema_version"] = json!("parity.prop-links.v3");
    r["analysis"] = json!(checks);
    r["duration_ms"] = json!(ms);
    r["checked_during_emission"] = json!(false);
    r["resource_budget"] = json!({"provider_candidates":512,"caller_candidates":512,
        "providers":32,"matches":256,"references_per_binding":32,"fields":32,"spreads":8,"choices":3,"references_per_side":512,"argument_nodes":96,"argument_depth":12,"syntax_units":8192});
    r
}

fn intern<'a>(names: &'a Json, keys: &mut Vec<&'a str>) -> Vec<usize> {
    names
        .as_array()
        .expect("property list")
        .iter()
        .map(|v| symbol(v, keys))
        .collect()
}

fn symbol<'a>(value: &'a Json, keys: &mut Vec<&'a str>) -> usize {
    let key = value.as_str().expect("interned string");
    if let Some(pos) = keys.iter().position(|k| *k == key) {
        return pos;
    }
    keys.push(key);
    keys.len() - 1
}

fn expr<'a>(e: &'a Json, keys: &mut Vec<&'a str>) -> String {
    if let Some(token) = e.get("literal") {
        format!("(.literal {})", symbol(token, keys))
    } else if let Some(slot) = e.get("read") {
        format!("(.read {})", slot[0].as_u64().expect("binding offset"))
    } else if let Some(get) = e.get("get") {
        format!(
            "(.get {} {})",
            expr(&get["base"], keys),
            symbol(&get["key"], keys)
        )
    } else if let Some(arg) = e.get("negate") {
        format!("(.negate {})", expr(arg, keys))
    } else if let Some(c) = e.get("choose") {
        format!(
            "(.choose {} {} {})",
            expr(&c["test"], keys),
            expr(&c["yes"], keys),
            expr(&c["no"], keys)
        )
    } else if let Some(obj) = e.get("object") {
        format!("(.object {})", config(obj, keys))
    } else {
        let call = e.get("jsx").expect("JSX call");
        format!(
            "(.jsx {} {} {})",
            expr(&call["factory"], keys),
            expr(&call["tag"], keys),
            config(&call["fields"], keys)
        )
    }
}

fn config<'a>(fields: &'a Json, keys: &mut Vec<&'a str>) -> String {
    let parts = fields.as_array().expect("config");
    let mut code = String::new();
    for part in parts {
        if let Some(field) = part.get("field") {
            write!(
                code,
                "(.put {} {} ",
                symbol(&field["key"], keys),
                expr(&field["value"], keys)
            )
            .expect("field");
        } else {
            let branch = part.get("branch").expect("conditional spread");
            write!(
                code,
                "(.branch {} {} {} ",
                expr(&branch["test"], keys),
                config(&branch["yes"], keys),
                config(&branch["no"], keys)
            )
            .expect("branch");
        }
    }
    code.push_str(".empty");
    code.extend(std::iter::repeat_n(')', parts.len()));
    code
}

fn shape<'a>(node: &'a Json, keys: &mut Vec<&'a str>) -> String {
    if node.is_array() {
        format!("(.fields {:?})", intern(node, keys))
    } else if let Some(index) = node["index"].as_u64() {
        format!(
            "(.branch {index} {} {})",
            shape(&node["yes"], keys),
            shape(&node["no"], keys)
        )
    } else {
        format!(
            "(.append {} {})",
            shape(&node["left"], keys),
            shape(&node["right"], keys)
        )
    }
}

fn obligation(digest: &str, items: &[Json]) -> Result<(String, String), String> {
    let ns = format!("Parity.PropLinks.B{digest}");
    let mut script = format!("{MODEL}\nnamespace {ns}\n");
    let mut audit = String::from(
        "'Parity.DataProps.relocation' does not depend on any axioms\n'Parity.PropLinks.verify' does not depend on any axioms\n'Parity.PropLinks.verifyBranches' does not depend on any axioms\n'Parity.PropLinks.arguments' does not depend on any axioms\n",
    );
    for (i, item) in items.iter().enumerate() {
        let binding = &item["component"]["binding"];
        let rest = binding["rest"].as_bool().ok_or("missing rest policy")?;
        let mut keys = vec!["key", "ref", "__proto__", "__self", "__source"];
        let [a, b] = [0, 1].map(|side| shape(&item["sites"][side]["supplied"], &mut keys));
        let pattern = intern(&binding["properties"], &mut keys);
        let shape = format!("AllBranches {a} {b} {pattern:?} {rest}");
        let branch_proof = "verifyBranches _ _ _ _ rfl rfl";
        if let Some(plans) = item.get("arguments") {
            let [x, y] = [0, 1].map(|side| config(&plans[side], &mut keys));
            writeln!(script,"theorem checked{i} : {shape} ∧ ArgumentsAgree {x} {y} {pattern:?} {rest} := ⟨{branch_proof}, arguments _ _ _ _ rfl rfl⟩").expect("argument theorem");
        } else {
            writeln!(script, "theorem checked{i} : {shape} := {branch_proof}")
                .expect("props theorem");
        }
        writeln!(script, "#print axioms checked{i}").expect("props audit");
        if script.len() > links::LIMIT {
            return Err("props proof exceeds byte budget".into());
        }
        writeln!(audit, "'{ns}.checked{i}' does not depend on any axioms").expect("props audit");
    }
    writeln!(script, "end {ns}").expect("props namespace");
    if script.len() > links::LIMIT {
        return Err("props proof exceeds byte budget".into());
    }
    Ok((script, audit))
}

pub(crate) fn run(args: &[String], report: &mut Json) -> Result<(), String> {
    *report = context();
    report["schema_version"] = json!("parity.prop-proof.v3");
    report["semantic_model"] = json!("jsx-prop-links-v3");
    report["status"] = json!("INCONCLUSIVE");
    report["resource_budget"] = json!({"proof_process_seconds":20,"lean_memory_mb":2048,"proof_bytes":links::LIMIT,"matches":256});
    let strict = args.first().is_some_and(|arg| arg == "--require-arguments");
    report["require_arguments"] = json!(strict);
    links::run_checked(
        &links::Spec {
            max_matches: 256,
            name: "prop",
            namespace: "PropLinks",
            section: "prop_links",
            sections: &["prop_links"],
            obligation,
        },
        &args[usize::from(strict)..],
        report,
        "matches",
        |scan| {
            if strict
                && (scan["skipped"] != 0
                    || scan["gaps"] != json!([[], []])
                    || !scan["matches"].as_array().is_some_and(|items| {
                        items.iter().all(|item| {
                            item["evaluation"] == "from_bindings" && item.get("arguments").is_some()
                        })
                    }))
            {
                return Err("argument coverage requires supported configs for every observed reference with no skipped inspections".into());
            }
            Ok(())
        },
    )
}
