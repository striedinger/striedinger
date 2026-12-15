use super::{Json, symbol};
use std::fmt::Write;

fn offset(span: &Json) -> u64 {
    span[0].as_u64().expect("slot start")
}

fn import<'a>(v: &'a Json, keys: &mut Vec<&'a str>) -> (usize, usize) {
    (symbol(&v["specifier"], keys), symbol(&v["export"], keys))
}

fn pattern<'a>(p: &'a Json, keys: &mut Vec<&'a str>, slots: &mut Vec<u64>) -> String {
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
        steps.push(format!("(.call {callee:?}, {pat})"));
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
    plan(&plans[1], keys, &format!("B{i}"), script);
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
    if let Some(closed) = extra {
        write!(claim, " ∧ ({closed})").expect("closed suffix");
        *proof = format!("⟨{proof}, {rule}, noFragments _ rfl⟩");
    } else {
        *proof = format!("⟨{proof}, {rule}⟩");
    }
}
