mod captures;
mod flow;
mod initialize;
mod operations;
use super::{Json, json, links, sha256};
use parity_core::PropLinks;
use std::fmt::Write;

const MODEL: &str = concat!(
    include_str!("../../../parity-core/proofs/DataProps.lean"),
    include_str!("../../../parity-core/proofs/PropLinks.lean"),
    include_str!("../../../parity-core/proofs/Evaluation.lean"),
    include_str!("../../../parity-core/proofs/Arguments.lean"),
    include_str!("../../../parity-core/proofs/Iterator.lean"),
    include_str!("../../../parity-core/proofs/CallerEntry.lean"),
    include_str!("../../../parity-core/proofs/SlotMap.lean"),
    include_str!("../../../parity-core/proofs/Initialize.lean"),
    include_str!("../../../parity-core/proofs/Captures.lean"),
    include_str!("../../../parity-core/proofs/CallerFlow.lean")
);
const SCOPE: &str = "Binding relocation at listed calls. From_bindings and mapped_bindings include config evaluation. Caller_flow checks the path from caller arguments to the config across changed enclosing functions. Initialization plans additionally derive immutable local values from caller arguments and named imports. Linked initializer calls evaluate the recorded helper bodies after module initialization. Entry plans cover the path from caller body entry to the config. No proof of caller invocation, remaining execution, all uses, rendering or application parity.";
const DOMAIN: &str = "Initialization and flow start with corresponding argument lists and external states. Entry starts after caller parameter initialization in corresponding states. Otherwise both calls must be reached with corresponding bindings for from_bindings or mapped_bindings or paired field results and choices for paired_values.";
const OBS: &str = "Equal bindings, defaults and ordered rest at invocation. Binding and flow proofs preserve config entries, effects and early throws. Closure creation preserves deferred code and lexical bindings. Array bindings preserve iterator effects and early close. Hoists cover allocation only. Capture layouts preserve declaration code and lexical targets independently of caller reachability. No claim about actual dispatch, scheduling or subsequent application behavior. Linked bodies preserve ordered reads, abstract external calls, return or throw. Initialization preserves ordered binding values or the first throw. Entry and flow retain expression statement effects and discard normal values. They additionally preserve reaching the config, bypass at a guard or earlier throw.";
const ASSUMPTIONS: [&str; 4] = [
    "Standard strict ESM and recorded imports. Corresponding live dependencies, globals and external choices. Mapped argument proofs assume corresponding read transitions. Initialization derives local reads and assumes matching live imports, primitive operations and any explicitly uncovered remainder. Linked calls assume successful module initialization, stable direct exports, corresponding module captures, external calls, globals and constructors. Flow assumes corresponding live reads and calls for every zero-argument named import initializer, even when separate initialization evidence links a body. Shared transitions for reads, getters, fresh objects and dense arrays, JSX and const initialization. Identifier calls use undefined receivers. Methods preserve their base. Assume corresponding terminating calls, global Boolean and Math reads, IsStrictlyEqual, arithmetic, relational comparison, computed access and template conversions, including identity, effects and throws. Allocation-only functions assume corresponding environments and fresh identities without body verification. Mutable let reads require corresponding live transitions and cannot derive flow. Fresh ordinary function identities and prototypes correspond. Closure cells capture lexical environments without reading values until invocation. Ordinary callback calls assume corresponding terminating transitions for invoked values, including effects, identity and throws. Package implementations are not verified. Flat array patterns assume corresponding GetIterator, cached next calls, result tests, property access, GetMethod, return calls and TypeErrors, including effects and throws. Use the same elision behavior on both sides, either skipping value per ECMAScript or reading it as observed in Bun 1.4.5. Hoisted functions allocate corresponding fresh opaque values. Any subsequent call requires an assumed transition. Capture layouts compare binding origins, named imports, stable module declaration bytes and offsets, and global names. Assume corresponding module cells including initialization state and transitive dependencies. They assume corresponding external environments and do not prove cell values or function behavior. Flow derives immutable local values in order and assumes corresponding live import and global undefined reads. Every listed fragment requires corresponding state transitions and completions. Exclude engine-specific diagnostic text.",
    "Production React jsx and jsxs pass an ordinary keyless config through. No prototype changes, defaultProps, cloning, mutation, intercepted dispatch or prop substitution before invocation.",
    "Same continuation for unchanged code, with corresponding states and identities. No other use exposes the modified declarations.",
    "Exclude source, locations, stack frames, instrumentation, allocation, timing, resources and weak reachability.",
];
const TRUST: [&str; 3] = [
    "Git, filesystem, SHA-256, pinned TypeScript emission, Oxc AST and bindings",
    "Parity provider relocation, import resolution, declaration pairing, initializer resolution and body lowering, initialization and slot order, caller path, iterator pattern, declaration, capture resolution and expression lowering, finite spread projection, closure conversion, slot and token interning, React and ECMAScript correspondence and Lean renderer",
    "Lean 4.36.0 toolchain and kernel for checked artifacts only",
];

fn context() -> Json {
    json!({"scope": SCOPE, "input_domain": DOMAIN, "observable_equivalence": OBS,
        "assumptions": ASSUMPTIONS, "trusted_computing_base": TRUST,
        "model_sha256": sha256(MODEL.as_bytes())})
}

pub(crate) fn analysis(checks: &PropLinks, ms: f64) -> Json {
    let mut r = context();
    r["schema_version"] = json!("parity.prop-links.v14");
    r["analysis"] = json!(checks);
    r["duration_ms"] = json!(ms);
    r["checked_during_emission"] = json!(false);
    r["resource_budget"] = json!({"provider_candidates":512,"caller_candidates":512,
        "providers":32,"matches":256,"references_per_binding":32,"fields":32,"spreads":8,"choices":3,"references_per_side":512,"argument_nodes":256,"caller_literal_bytes":1024,"literal_bytes_per_node":256,"argument_depth":24,"call_arguments":8,"array_elements":32,"callback_parameters":8,"callback_captures":16,"callback_bytes":4096,"pattern_elements":16,"declaration_bytes":8192,"declaration_parameters":8,"declarations":16,"declaration_captures":64,"flow_slots":128,"entry_steps":64,"entry_depth":32,"entry_nodes":128,"parameters":16,"prefix_calls":8,"provider_pairs":128,"pattern_fields":32,"initialized_slots":64,"config_imports":32,"syntax_units":8192});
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

fn values<'a>(list: &'a Json, keys: &mut Vec<&'a str>) -> String {
    let items = list.as_array().expect("expression list");
    let mut out = String::new();
    for item in items {
        write!(out, "(.cons {} ", expr(item, keys)).expect("value list");
    }
    out.push_str(".nil");
    out.extend(std::iter::repeat_n(')', items.len()));
    out
}

fn captures(c: &Json) -> Vec<u64> {
    c["captures"]
        .as_array()
        .expect("closure cells")
        .iter()
        .map(|slot| slot[0].as_u64().expect("capture slot"))
        .collect()
}

fn expr<'a>(e: &'a Json, keys: &mut Vec<&'a str>) -> String {
    if let Some(token) = e.get("literal") {
        format!("(.literal {})", symbol(token, keys))
    } else if let Some(slot) = e.get("read") {
        format!("(.read {})", slot[0].as_u64().expect("binding offset"))
    } else if let Some(index) = e.get("local") {
        format!("(.read {})", index.as_u64().expect("callback local"))
    } else if let Some(c) = e.get("closure") {
        let captures = captures(c);
        let name = symbol(&c["name"], keys);
        let code = symbol(&c["code_sha256"], keys);
        let arity = c["arity"].as_u64().expect("callback arity");
        let returns = c["returns"].as_bool().expect("callback completion");
        format!(
            "(checkedClosure ⟨{name}, {code}, {arity}, {returns}⟩ {captures:?} {} rfl)",
            expr(&c["body"], keys)
        )
    } else if let Some(c) = e.get("invoke") {
        let index = c["index"].as_u64().expect("callback target");
        format!("(.call {index} none {})", values(&c["arguments"], keys))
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
    } else if e.get("global_undefined").is_some() {
        ".globalUndefined".into()
    } else if let Some(items) = e.get("array") {
        format!("(.array {})", values(items, keys))
    } else if let Some(l) = e.get("logical") {
        let op = match l["op"].as_str() {
            Some("and") => ".andThen",
            Some("or") => ".orElse",
            Some("nullish") => ".nullish",
            _ => unreachable!("logical operation"),
        };
        format!(
            "(.logical {op} {} {})",
            expr(&l["left"], keys),
            expr(&l["right"], keys)
        )
    } else if let Some(call) = e.get("call") {
        let slot = call["slot"][0].as_u64().expect("callee offset");
        let binding = initialize::import(&call["binding"], keys);
        format!(
            "(.call {slot} (some {binding:?}) {})",
            values(&call["arguments"], keys)
        )
    } else {
        operations::render(e, keys)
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

fn actions<'a>(plan: &'a Json, keys: &mut Vec<&'a str>) -> String {
    let mut output = String::from("[");
    for (i, action) in plan["actions"]
        .as_array()
        .expect("caller actions")
        .iter()
        .enumerate()
    {
        if i != 0 {
            output.push_str(", ");
        }
        let role = action["role"].as_str().expect("caller role");
        let [start, end] = [0, 1].map(|j| action["source"][j].as_u64().expect("action range"));
        let op = &action["operation"];
        let operation = if let Some(e) = op.get("evaluate") {
            format!(".evaluate {}", expr(e, keys))
        } else if let Some(store) = op.get("store") {
            let slot = store["slot"][0].as_u64().expect("const slot");
            format!(".storeSlot {slot} {}", expr(&store["value"], keys))
        } else if let Some(iterate) = op.get("iterate") {
            let slots = iterate["slots"]
                .as_array()
                .expect("pattern slots")
                .iter()
                .map(|slot| {
                    if slot.is_null() {
                        "none".to_owned()
                    } else {
                        format!("some {}", slot[0].as_u64().expect("pattern slot"))
                    }
                })
                .collect::<Vec<_>>()
                .join(", ");
            format!(".iterate [{slots}] {}", expr(&iterate["value"], keys))
        } else if let Some(f) = op.get("hoist") {
            let slot = f["slot"][0].as_u64().expect("function slot");
            format!(".hoist {slot} {}", captures::declaration(f, keys))
        } else if let Some(call) = op.get("call") {
            let slot = call["slot"][0].as_u64().expect("call slot");
            let target = call["callee"]["read"][0]
                .as_u64()
                .expect("imported binding");
            format!(".call0 {slot} {target}")
        } else {
            assert_eq!(op, "fragment");
            ".fragment".to_owned()
        };
        write!(output, "⟨.{role}, {start}, {end}, {operation}⟩").expect("caller step");
    }
    output.push(']');
    output
}

fn entry_claim<'a>(
    i: usize,
    plans: &'a Json,
    keys: &mut Vec<&'a str>,
    script: &mut String,
) -> (String, String) {
    let a = actions(&plans[0], keys);
    let b = if plans[0] == plans[1] {
        format!("left{i}")
    } else {
        actions(&plans[1], keys)
    };
    writeln!(
        script,
        "private def left{i} : List Action := {a}\nprivate def right{i} : List Action := {b}"
    )
    .expect("entry paths");
    let claim = format!("EntryAgree left{i} right{i} input{i} output{i} fields{i} rest{i}");
    let proof = "entry _ _ _ _ _ _ rfl args";
    if plans[0]["fragments"] == 0 {
        (
            format!("{claim} ∧ (∀ {{S V : Type}} (l r : Fragments S V), Correspond left{i} l r)"),
            format!("⟨{proof}, noFragments _ rfl⟩"),
        )
    } else {
        (claim, proof.into())
    }
}

fn obligation(digest: &str, items: &[Json]) -> Result<(String, String), String> {
    let ns = format!("Parity.PropLinks.B{digest}");
    let mut script = format!("{MODEL}\nnamespace {ns}\n");
    let mut audit = String::from(
        "'Parity.DataProps.relocation' does not depend on any axioms\n'Parity.PropLinks.verify' does not depend on any axioms\n'Parity.PropLinks.verifyBranches' does not depend on any axioms\n'Parity.PropLinks.arguments' does not depend on any axioms\n'Parity.PropLinks.entry' does not depend on any axioms\n'Parity.PropLinks.noFragments' does not depend on any axioms\n'Parity.PropLinks.invokeRename' does not depend on any axioms\n'Parity.PropLinks.mapped' does not depend on any axioms\n'Parity.PropLinks.Init.independentCalls' does not depend on any axioms\n'Parity.PropLinks.Init.prove' does not depend on any axioms\n'Parity.PropLinks.Captures.prove' does not depend on any axioms\n'Parity.PropLinks.Flow.prove' does not depend on any axioms\n",
    );
    let mut declarations = captures::Layouts::default();
    for (i, item) in items.iter().enumerate() {
        let binding = &item["component"]["binding"];
        let rest = binding["rest"].as_bool().ok_or("missing rest policy")?;
        let mut keys = vec!["key", "ref", "__proto__", "__self", "__source"];
        let captures = item
            .get("capture_layout")
            .map(|layouts| declarations.claim(layouts, &mut keys, &mut script));
        let [a, b] = [0, 1].map(|side| shape(&item["sites"][side]["supplied"], &mut keys));
        let pattern = intern(&binding["properties"], &mut keys);
        let mut shape = format!("AllBranches {a} {b} {pattern:?} {rest}");
        let mut branch_proof = "verifyBranches _ _ _ _ rfl rfl";
        if let Some(claim) = captures {
            shape = format!("({shape} ∧ {claim})");
            branch_proof = "⟨verifyBranches _ _ _ _ rfl rfl, Captures.prove _ _ rfl rfl⟩";
        }
        if let Some(plans) = item.get("arguments") {
            let x = config(&plans[0], &mut keys);
            let y = if plans[0] == plans[1] {
                format!("input{i}")
            } else {
                config(&plans[1], &mut keys)
            };
            writeln!(script, "private def input{i} : Config := {x}\nprivate def output{i} : Config := {y}\nprivate def fields{i} : List Key := {pattern:?}\nprivate def rest{i} := {rest}").expect("argument inputs");
            let args = format!("ArgumentsAgree input{i} output{i} fields{i} rest{i}");
            let (mut claim, mut proof) = if let Some(map) = item.get("slot_map") {
                let pairs = map["pairs"]
                    .as_array()
                    .ok_or("missing slot pairs")?
                    .iter()
                    .map(|pair| {
                        let [a, b] =
                            [0, 1].map(|i| pair["slots"][i][0].as_u64().expect("slot offset"));
                        (a, b)
                    })
                    .collect::<Vec<_>>();
                (
                    format!("MappedAgree {pairs:?} input{i} output{i} fields{i} rest{i}"),
                    "mapped _ _ _ _ _ rfl rfl rfl".into(),
                )
            } else if item["evaluation"] == "caller_flow" {
                flow::claim(i, item, &mut keys, &mut script)
            } else if let Some(paths) = item.get("entry") {
                let (claim, proof) = entry_claim(i, paths, &mut keys, &mut script);
                (
                    format!("{args} ∧ {claim}"),
                    format!(
                        "(by\n    have args : {args} := arguments _ _ _ _ rfl rfl\n    exact ⟨args, {proof}⟩)"
                    ),
                )
            } else {
                (args, "arguments _ _ _ _ rfl rfl".into())
            };
            if item["evaluation"] != "caller_flow" && item.get("flow").is_some() {
                let (flow, rule) = flow::claim(i, item, &mut keys, &mut script);
                claim = format!("({claim}) ∧ {flow}");
                proof = format!("⟨{proof}, {rule}⟩");
            }
            claim = format!("({claim})");
            initialize::extend(i, item, &mut keys, &mut script, &mut claim, &mut proof);
            writeln!(
                script,
                "theorem checked{i} : {shape} ∧ {claim} := ⟨{branch_proof}, {proof}⟩"
            )
            .expect("site theorem");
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
    report["schema_version"] = json!("parity.prop-proof.v14");
    report["semantic_model"] = json!("jsx-prop-links-v14");
    report["status"] = json!("INCONCLUSIVE");
    report["resource_budget"] = json!({"proof_process_seconds":20,"lean_memory_mb":2048,"proof_bytes":links::LIMIT,"matches":256});
    let require_flow = args.first().is_some_and(|arg| arg == "--require-flow");
    report["require_flow"] = json!(require_flow);
    let require_entry = args.first().is_some_and(|arg| arg == "--require-entry");
    report["require_entry"] = json!(require_entry);
    let require_links = args
        .first()
        .is_some_and(|arg| arg == "--require-linked-calls");
    report["require_linked_calls"] = json!(require_links);
    let require_initialization = require_links
        || args
            .first()
            .is_some_and(|arg| arg == "--require-initialization");
    report["require_initialization"] = json!(require_initialization);
    let strict = require_entry
        || require_initialization
        || args.first().is_some_and(|arg| arg == "--require-arguments");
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
        &args[usize::from(strict || require_flow)..],
        report,
        "matches",
        |scan| {
            if require_flow
                && (scan["skipped"] != 0
                    || scan["gaps"] != json!([[], []])
                    || !scan["matches"]
                        .as_array()
                        .is_some_and(|items| items.iter().all(|item| item.get("flow").is_some())))
            {
                return Err("caller flow requires a closed path from parameters to every observed config with no gaps or skipped inspections".into());
            }
            if strict
                && (scan["skipped"] != 0
                    || scan["gaps"] != json!([[], []])
                    || !scan["matches"].as_array().is_some_and(|items| {
                        items.iter().all(|item| {
                            item["evaluation"] == "from_bindings" && item.get("arguments").is_some()
                        })
                    }))
            {
                return Err("argument coverage requires identical surrounding modules and supported configs for every observed reference with no skipped inspections".into());
            }
            if require_initialization
                && !scan["matches"].as_array().is_some_and(|items| {
                    items.iter().all(|item| {
                        item.get("entry").is_some()
                            && item["initialization"]["remaining_fragments"] == 0
                    })
                })
            {
                return Err("initialization requires modeled parameters, resolved config reads and a fragment-free remaining path at every site".into());
            }
            if require_links {
                initialize::require_links(&scan["matches"])?;
            }
            if require_entry
                && !scan["matches"].as_array().is_some_and(|items| {
                    items.iter().all(|item| {
                        item["entry"].as_array().is_some_and(|pair| {
                            pair.len() == 2 && pair.iter().all(|plan| plan["fragments"] == 0)
                        })
                    })
                })
            {
                return Err("caller entry requires a complete path without unmodeled fragments at every matched config".into());
            }
            Ok(())
        },
    )
}
