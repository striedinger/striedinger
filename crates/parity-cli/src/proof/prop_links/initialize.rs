use super::{Json, symbol};
use std::fmt::Write;

fn offset(span: &Json) -> u64 {
    span[0].as_u64().expect("slot start")
}

pub(super) fn import<'a>(v: &'a Json, keys: &mut Vec<&'a str>) -> (usize, usize) {
    (symbol(&v["specifier"], keys), symbol(&v["export"], keys))
}

pub(super) fn pattern<'a>(p: &'a Json, keys: &mut Vec<&'a str>, slots: &mut Vec<u64>) -> String {
    if let Some(slot) = p.get("single") {
        slots.push(offset(slot));
        return ".single".into();
    }
    let fields = p["record"]
        .as_array()
        .expect("record pattern")
        .iter()
        .map(|field| {
            let name = symbol(&field["key"], keys);
            let fallback = field.get("fallback").map_or_else(
                || "none".to_owned(),
                |v| format!("some {}", symbol(v, keys)),
            );
            slots.push(offset(&field["slot"]));
            format!("({name}, {fallback})")
        })
        .collect::<Vec<_>>();
    format!(".record [{}]", fields.join(", "))
}

fn body<'a>(target: &'a Json, keys: &mut Vec<&'a str>) -> String {
    let body = &target["body"];
    if let Some(v) = body.get("result") {
        return format!("(.result {})", super::expr(v, keys));
    }
    if let Some(v) = body.get("raise") {
        return format!("(.raise {})", super::expr(v, keys));
    }
    let guard = &body["guard_error"];
    format!(
        "(.guardError {} {})",
        super::expr(&guard["value"], keys),
        symbol(&guard["message"], keys)
    )
}

pub(super) fn linked(init: &Json) -> bool {
    init["remaining_calls"] == 0
        && init["plans"].as_array().is_some_and(|plans| {
            plans.len() == 2
                && plans.iter().all(|p| {
                    p["declarations"].as_array().is_some_and(|items| {
                        items.iter().all(|d| d["link"].get("linked").is_some())
                    })
                })
        })
}

pub(super) fn require_links(items: &Json) -> Result<(), String> {
    let items = items.as_array().ok_or("missing matches")?;
    let mut found = false;
    for item in items {
        let init = &item["initialization"];
        if item["assumed_expression_calls"] != 0
            || item["deferred_calls"] != 0
            || item["allocation_only"] != 0
            || item["assumed_coercions"] != 0
        {
            return Err(
                "linked calls require no assumed non-JSX calls, deferred calls, opaque allocations or coercion sites in caller expressions"
                    .into(),
            );
        }
        if !linked(init) {
            return Err("linked calls require every zero-argument initializer to resolve to a supported pair of local function bodies, including no calls after the modeled prefix".into());
        }
        found |= init["plans"][0]["declarations"][0].is_object();
    }
    if !found {
        return Err("linked calls require at least one observed initializer call".into());
    }
    Ok(())
}

fn plan<'a>(v: &'a Json, keys: &mut Vec<&'a str>, name: &str, script: &mut String) {
    let mut slots = Vec::new();
    let mut steps = Vec::new();
    for (i, p) in v["parameters"]
        .as_array()
        .expect("parameters")
        .iter()
        .enumerate()
    {
        let pat = pattern(p, keys, &mut slots);
        steps.push(format!("(.argument {i}, {pat})"));
    }
    for decl in v["declarations"].as_array().expect("declarations") {
        let callee = import(&decl["call"], keys);
        let pat = pattern(&decl["pattern"], keys, &mut slots);
        let source = if let Some(target) = decl["link"].get("linked") {
            let home = symbol(&target["module"], keys);
            format!(".linked {callee:?} {home} {}", body(target, keys))
        } else {
            format!(".call {callee:?}")
        };
        steps.push(format!("({source}, {pat})"));
    }
    let mut live = Vec::new();
    for binding in v["imports"].as_array().expect("imports") {
        slots.push(offset(&binding["slot"]));
        live.push(import(&binding["binding"], keys));
    }
    writeln!(script,"private def init{name} : Init.Steps := [{}]\nprivate def live{name} : List Init.ImportRef := {live:?}\nprivate def slots{name} : List Nat := {slots:?}",steps.join(", ")).expect("initialization plan");
}

pub(super) fn extend<'a>(
    i: usize,
    v: &'a Json,
    keys: &mut Vec<&'a str>,
    script: &mut String,
    claim: &mut String,
    proof: &mut String,
) {
    let Some(init) = v.get("initialization") else {
        return;
    };
    let plans = &init["plans"];
    plan(&plans[0], keys, &format!("A{i}"), script);
    if plans[0] == plans[1] {
        for name in ["init", "live", "slots"] {
            writeln!(script, "private def {name}B{i} := {name}A{i}").expect("shared initializer");
        }
    } else {
        plan(&plans[1], keys, &format!("B{i}"), script);
    }
    let mut path = "none".to_owned();
    let mut extra = None;
    if let Some(n) = init.get("remaining_fragments") {
        let count = plans[0]["declarations"]
            .as_array()
            .expect("initialized declarations")
            .len();
        writeln!(script, "private def suffix{i} := left{i}.drop {count}").expect("caller suffix");
        path = format!("(some suffix{i})");
        if n == 0 {
            extra = Some(format!(
                "∀ {{S V : Type}} (l r : Fragments S V), Correspond suffix{i} l r"
            ));
        }
    }
    write!(claim," ∧ Init.Agree initA{i} initB{i} liveA{i} liveB{i} slotsA{i} slotsB{i} {path} input{i} output{i} fields{i} rest{i}").expect("initialization theorem");
    let rule = "Init.prove _ _ _ _ _ _ _ _ _ _ _ rfl rfl rfl rfl rfl rfl rfl";
    if linked(init) && plans[0]["declarations"][0].is_object() {
        write!(claim, " ∧ Init.Independent initA{i} suffix{i}").expect("call independence");
        *proof = format!("⟨{proof}, {rule}, Init.independentCalls _ _ rfl rfl⟩");
        if let Some(closed) = extra {
            *claim = format!("({claim}) ∧ ({closed})");
            *proof = format!("⟨{proof}, noFragments _ rfl⟩");
        }
    } else if let Some(closed) = extra {
        write!(claim, " ∧ ({closed})").expect("closed suffix");
        *proof = format!("⟨{proof}, {rule}, noFragments _ rfl⟩");
    } else {
        *proof = format!("⟨{proof}, {rule}⟩");
    }
}
