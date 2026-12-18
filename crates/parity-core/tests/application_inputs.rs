use parity_core::application_inputs;
use serde_json::{Value, json};

fn inputs(text: &str) -> Vec<Value> {
    application_inputs([text, text], &["run"])
        .vectors
        .into_iter()
        .map(|v| json!(v.arguments))
        .collect()
}

#[test]
fn solve_joint_slot_bounds_through_aliases_and_destructuring() {
    let source = r"export function run({account:{code: key}},n){
        const x=n;
        if(x<41)return;
        if(43<=x)return;
        return key.startsWith('AB') && key.endsWith('Z') && key.length===7
    }";
    assert_eq!(
        inputs(source)[0],
        json!([{"account":{"code":"ABaaaaZ"}},41])
    );
    assert!(inputs(source).contains(&json!([{"account":{"code":"ABaaaaZ"}},42])));
}

#[test]
fn follow_elements_and_patterns_by_resolved_binding() {
    let text = r"export function run({rows}, tasks) {
        function shadow(rows){return rows.kind==='ignored'}
        for (const t of tasks) if(t.phase===-23)return false;
        return rows.some(({meta})=>/^[A-Z]{2}\d$/.test(meta.id))
    }";
    assert_eq!(
        inputs(text)[0],
        json!([{"rows":[{"meta":{"id":"AA0"}}]},[{"phase":-23}]])
    );
}

#[test]
fn preserve_arms_from_both_sides_and_bound_generation() {
    let a = "export function run(x){switch(x.mode){case 'open':return 1;case 'close':return 2;}}";
    let b = a.replace("open", "create");
    let plan = application_inputs([a, &b], &["run"]);
    assert_eq!(plan.vectors.len(), 3);
    assert_eq!(plan.vectors[0].arguments, vec![json!({"mode":"create"})]);
    assert_eq!(plan.vectors, application_inputs([&b, a], &["run"]).vectors);
    assert_eq!(inputs("export function run(x) {"), Vec::<Value>::new());
    assert!(
        inputs(&format!(
            "export function run(x){{return [{}]}}",
            (0..100)
                .map(|n| format!("x.p{n}"))
                .collect::<Vec<_>>()
                .join(",")
        ))
        .iter()
        .all(|args| args[0].as_object().is_some_and(|map| map.len() <= 64))
    );
}

#[test]
fn infer_tuple_dependencies_from_resolved_imports_only() {
    let source = r"import {read as slot} from 'lib';
        export function run(x){
            function nested(slot){const [a]=slot(x)}
            const [value]=slot(x);
            return value ? 1 : 0;
        }";
    let plan = application_inputs([source, source], &["run"]);
    assert_eq!(
        plan.tuples.into_iter().collect::<Vec<_>>(),
        [("lib".to_owned(), "read".to_owned())]
    );
    let shadow = source.replace("const [value]=slot(x);", "const value=x;");
    assert!(
        application_inputs([&shadow, &shadow], &["run"])
            .tuples
            .is_empty()
    );
}

#[test]
fn path_models_use_bounded_slots_and_never_emit_source_strings() {
    let text = r#"export function run(x, y) {
        if (x.tag !== "(assert false)") return;
        if (x.n + y === 91 && 3*x.n - y === 17) return true
    }"#;
    let plan = application_inputs([text, text], &["run"]);
    assert!((1..=4).contains(&plan.queries.len()));
    assert!(plan.queries.iter().any(|q| q.width() == 3));
    for q in &plan.queries {
        assert!(q.smt().len() <= 4096);
        assert!(!q.smt().contains("assert false"));
        assert!(q.materialize(&[]).is_none());
        assert!(q.materialize(&vec![usize::MAX; q.width()]).is_none());
        assert!(q.materialize(&vec![0; q.width()]).is_some());
    }
}

#[test]
fn receiver_plans_follow_aliases_and_exclude_shadowed_parameters() {
    let text =
        "export function run(x,y){const alias=y;function f(x){x.call()}return alias.send(x)}";
    let plan = application_inputs([text, text], &["run"]);
    assert_eq!(
        plan.receivers.into_iter().collect::<Vec<_>>(),
        [("run".to_string(), 1)]
    );
}

#[test]
fn call_inputs_keep_argument_order_and_resolved_bindings() {
    let source = r#"
        function matches({token},count){return token==="real" && count===41}
        function call(fn,n,v){const check=fn; return check(v,n)}
        function unused(x){return x.token==="wrong"}
        export function run(a,{row}){return call(matches,a,row)}
    "#;
    let plan = application_inputs([source, source], &["run"]);
    let hit = plan
        .calls
        .iter()
        .find(|v| json!(v.input.arguments) == json!([41,{"row":{"token":"real"}}]))
        .expect("forwarded slots");
    assert_eq!(
        hit.calls
            .iter()
            .map(|&[lo, hi]| &source[lo as usize..hi as usize])
            .collect::<Vec<_>>(),
        ["call(matches,a,row)", "check(v,n)"]
    );
    assert_eq!(hit.module_sha256.len(), 64);
    assert!(
        plan.calls
            .iter()
            .all(|v| !json!(v.input.arguments).to_string().contains("wrong"))
    );
}

#[test]
fn callback_hints_are_scoped_to_the_invocation() {
    let text = r#"
        const good=({kind})=>kind==="keep";
        const use=(rows,predicate)=>rows.some(predicate);
        export function run(a,b){return use(a,good)||use(b,good)}
    "#;
    let calls = application_inputs([text, text], &["run"]).calls;
    for slot in [0, 1] {
        assert!(
            calls
                .iter()
                .any(|c| c.input.arguments[slot][0]["kind"] == "keep"
                    && c.input.arguments[1 - slot].is_string())
        );
    }
    let shadow = r#"function check(t){return t.tag==="secret"} export function run(a,check){return check(a)}"#;
    assert_eq!(application_inputs([shadow, shadow], &["run"]).calls, vec![]);
}

#[test]
fn recursion_reassignment_and_alias_cycles_do_not_escape_the_budget() {
    let a = "function f(x){return x.p===1||g(x)} function g(x){return f(x)} export function run(a){return f(a)}";
    let b = a.replace('1', "2");
    let plan = application_inputs([a, &b], &["run"]);
    assert!(!plan.calls.is_empty() && plan.calls.len() <= 6);
    assert!(plan.calls.iter().all(|c| c.calls.len() <= 2));
    assert_eq!(plan.calls, application_inputs([&b, a], &["run"]).calls);
    for s in [
        r#"let f=x=>x.a==="x";f=other; export function run(x){return f(x)}"#,
        "const f=g,g=f; export function run(x){return f(x)}",
        "function f(a){return a.tag===1} export function run(x){return f(...x)}",
    ] {
        assert_eq!(application_inputs([s, s], &["run"]).calls, vec![]);
    }
}

#[test]
fn helper_queries_bind_reordered_slots() {
    let text = "const result=(x,y)=>x+y===91 && 3*x-y===17 ? 5:0; export function run(b,a){return result(a,b)}";
    let plan = application_inputs([text, text], &["run"]);
    assert!(plan.queries.iter().any(|q| {
        q.width() == 2
            && q.materialize(&[1_000_027, 1_000_064])
                .is_some_and(|v| v.arguments == [json!(64), json!(27)])
    }));
}
