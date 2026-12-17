use parity_core::{ProjectFile, prop_links};
use serde_json::{Value, json};
use std::collections::BTreeMap;

const VIEW: &str = r#"export function Button({ title, type = "button", ...other }) {
    return render(title, type, other);
}"#;
const MOVED: &str = r#"export function Button(input) {
    const { title, type = "button", ...other } = input;
    return render(title, type, other);
}"#;
const PREFIX: &str = r#"import {jsx as create,jsxs as many} from "react/jsx-runtime";
import {Button as View} from "./button";
"#;
const CALL: &str = r#"create(View, { title: data.title, "data-id": "🚀" })"#;

fn files<'a>(view: &'a str, client: &'a str) -> BTreeMap<String, ProjectFile<'a>> {
    [("button.js", view), ("parent.js", client)]
        .into_iter()
        .map(|(path, text)| {
            (
                path.to_string(),
                ProjectFile {
                    path,
                    text: Some(text),
                },
            )
        })
        .collect()
}

fn check(views: [&str; 2], clients: [&str; 2]) -> Value {
    json!(prop_links([
        &files(views[0], clients[0]),
        &files(views[1], clients[1])
    ]))
}

#[test]
fn pair_import_aliases_and_exact_utf8_call_bytes() {
    let a = format!("{PREFIX}export function Foo(data){{return [{CALL},many(View,{{}})]}}");
    let b = format!("const label = '東京';\n{a}");
    for (views, clients) in [([VIEW, MOVED], [&a, &b]), ([MOVED, VIEW], [&b, &a])] {
        let r = check(views, clients.map(String::as_str));
        assert_eq!(r["truncated"], false);
        assert_eq!(r["matches"].as_array().unwrap().len(), 2);
        let item = &r["matches"][0];
        assert_eq!(item["local"], "View");
        assert_eq!(item["provider"], "button.js");
        assert_eq!(item["component"]["binding"]["defaults"], 1);
        assert_eq!(item["component"]["binding"]["rest"], true);
        assert_eq!(
            item["call_sha256"],
            json!([
                parity_core::sha256(CALL.as_bytes()),
                parity_core::sha256(CALL.as_bytes())
            ])
        );
        for (i, source) in clients.iter().enumerate() {
            let site = &item["sites"][i];
            assert_eq!(site["supplied"], json!(["title", "data-id"]));
            let [start, end]: [usize; 2] = serde_json::from_value(site["call"].clone()).unwrap();
            assert_eq!(&source[start..end], CALL);
        }
        assert_eq!(r["matches"][1]["sites"][0]["factory"], "jsxs");
        assert_eq!(r["matches"][1]["sites"][0]["supplied"], json!([]));
    }
}

#[test]
fn no_config_credit_for_dynamic_or_reserved_fields() {
    for props in [
        "args",
        "{...args}",
        "{ get title(){return 1} }",
        "{set title(x){}}",
        "{title(){}}",
        "{['title']:1}",
        "{[k]:1}",
        "{ title:1, title:2 }",
        "{title:1, 'title':2}",
        "{'__proto__':null}",
        "{ __proto__: proxy }",
        "{key: 'k'}",
        "{ref}",
        "{__self: x}",
        "{__source:x}",
        "{'2':1}",
        r"{'\x6bey':0}",
        r"{r\u0065f:0}",
    ] {
        let client = format!("{PREFIX}create(View,{props})");
        let r = check([VIEW, MOVED], [&client; 2]);
        assert_eq!(r["matches"], json!([]), "{props}");
        assert_eq!(r["gaps"][0][0]["reason"], "unsupported_use", "{props}");
    }
}

#[test]
fn reject_shadowing_escapes_writes_ambiguity_and_mutations() {
    let client = format!("{PREFIX}{CALL}");
    for code in [
        format!("{PREFIX}function f(create){{return {CALL}}}"),
        format!("{PREFIX}function f(View){{return {CALL}}}"),
        format!("{client};const extra = View"),
        format!("{client};export {{View}}"),
        format!("{client};View(null)"),
        format!("{client};create(View,{{...data}})"),
        format!("{client};eval('View(null)')"),
        format!("{client};View=other"),
        client.replace("react/jsx-runtime", "fake"),
        client.replace("create(View", "create?.(View"),
        client.replace("Button as", "Other as"),
        client.replace("./button", "./missing"),
        format!("{PREFIX}create(View,{{}},key)"),
        format!("{PREFIX}Reflect.apply(create,null,[View,{{}}])"),
    ] {
        let r = check([VIEW, MOVED], [&code; 2]);
        assert!(r.is_null() || r["matches"] == json!([]), "{code}");
    }
    for changed in [
        format!("{MOVED}\nButton = x;"),
        MOVED.replace("render(", "different("),
        MOVED.replace("const", "let"),
        MOVED.replace("button", "changed"),
    ] {
        let original = if changed.contains("Button =") {
            format!("{VIEW}\nButton = x;")
        } else {
            VIEW.to_string()
        };
        assert!(check([&original, &changed], [&client; 2]).is_null());
    }
    for other in [
        client.replace("data.title", "null"),
        client.replace("create(View", "many(View"),
    ] {
        let r = check([VIEW, MOVED], [&client, &other]);
        assert_eq!(r["matches"], json!([]));
        assert_eq!(r["gaps"][1][0]["reason"], "changed_call_or_import");
    }
    let mut second = files(MOVED, &client);
    second.insert(
        "button/index.js".into(),
        ProjectFile {
            path: "button/index.js",
            text: Some(MOVED),
        },
    );
    let r = json!(prop_links([&files(VIEW, &client), &second]));
    assert_eq!(r["matches"], json!([]));
    assert_eq!(r["gaps"][0][0]["reason"], "unpaired_binding");
}

#[test]
fn enforce_reference_and_key_limits() {
    let fields = (0..33)
        .map(|i| format!("p{i}:1"))
        .collect::<Vec<_>>()
        .join(",");
    for client in [
        format!("{PREFIX}create(View,{{{fields}}})"),
        format!("{PREFIX}{}", format!("{CALL};").repeat(33)),
    ] {
        assert_eq!(check([VIEW, MOVED], [&client; 2])["matches"], json!([]));
    }
}

#[test]
fn check_every_spread_path_in_creation_order() {
    let code = format!(
        "{PREFIX}create(View,{{a,...{{b}},...(x ? {{c}} : y ? {{c,d}} : null), e, ...(z ? {{f}} : {{}})}})"
    );
    let r = check([VIEW, MOVED], [&code; 2]);
    assert_eq!(r["gaps"], json!([[], []]));
    assert_eq!(
        r["matches"][0]["sites"][0]["supplied"],
        json!({
            "left":{"left":{"left":["a","b"],"right":{"index":0,"yes":["c"],"no":{"index":1,"yes":["c","d"],"no":[]}}},"right":["e"]},
            "right":{"index":2,"yes":["f"],"no":[]}
        })
    );
    for invalid in [
        "...(x ? {} : {key})",
        "...(x ? null : {get title(){}})",
        "...(x ? {} : {...args})",
        "...(x ? {} : {__proto__:null})",
        "...(x ? {} : {['x']:3})",
        "...(x ? {} : {'0':3})",
        "...(x ? {} : undefined)",
        "...(x && {title})",
        "...({ref})",
        "...{title},title",
        "title,...(x ? {} : {title})",
        "...(x ? {title} : {}),...(y ? {} : {title})",
        "...(x?{}:{}),...(x?{}:{}),...(x?{}:{}),...(x?{}:{})",
        "...{},...{},...{},...{},...{},...{},...{},...{},...{}",
    ] {
        let code = format!("{PREFIX}create(View,{{{invalid}}})");
        let r = check([VIEW, MOVED], [&code; 2]);
        assert_eq!(r["matches"], json!([]), "{invalid}");
        assert_eq!(r["gaps"][0][0]["reason"], "unsupported_use", "{invalid}");
    }
}

#[test]
fn partition_uses_by_binding_and_account_for_missing_callers() {
    let code = format!(
        "{PREFIX}{CALL};create(View,{{...unknown}});import {{Button as Other}} from './button';create(Other,{{}})"
    );
    let extra = r"import {B\u0075tton as Link} from './button';consume(Link);";
    let mut candidate = files(MOVED, &code);
    candidate.insert(
        "extra.js".into(),
        ProjectFile {
            path: "extra.js",
            text: Some(extra),
        },
    );
    let r = json!(prop_links([&files(VIEW, &code), &candidate]));
    assert_eq!(r["matches"].as_array().unwrap().len(), 1);
    assert_eq!(r["matches"][0]["local"], "Other");
    for (side, expected) in [2, 3].into_iter().enumerate() {
        let gaps = r["gaps"][side].as_array().unwrap();
        assert_eq!(gaps.len(), expected);
        for gap in gaps {
            let [start, end]: [usize; 2] =
                serde_json::from_value(gap["reference"].clone()).unwrap();
            let source = if gap["caller"] == "extra.js" {
                extra
            } else {
                &code
            };
            assert_eq!(gap["local"], &source[start..end]);
        }
    }
    assert_eq!(r["gaps"][0][0]["reason"], "unsupported_sibling");
    assert_eq!(r["gaps"][0][1]["reason"], "unsupported_use");
    assert_eq!(r["gaps"][1][0]["reason"], "unsupported_use");
}

#[test]
fn reference_budget_blocks_certification() {
    let client = format!("{PREFIX}{}", "void View;".repeat(513));
    let r = check([VIEW, MOVED], [&client; 2]);
    assert_eq!(r["truncated"], true);
    assert_eq!(r["matches"], json!([]));
}

fn caller(config: &str) -> String {
    format!("{PREFIX}export function render(data, flag, other){{return create(View, {config})}}")
}

#[test]
fn evaluate_from_bound_slots_and_pair_nonidentical_configs() {
    let a = caller(
        r#"{title:data.title, ...(flag ? {extra: other} : null), end: !data.end, child: create("button", {id:data.id})}"#,
    );
    let b = caller(
        r#"{...{title:data["title"]}, ...(flag ? {extra: other} : {}), end: !data.end, child: create("button", {id:data["id"]})}"#,
    );
    for pair in [[&a, &b], [&b, &a]] {
        let r = check([VIEW, MOVED], pair.map(String::as_str));
        let m = &r["matches"][0];
        assert_eq!(m["evaluation"], "from_bindings");
        assert_ne!(m["call_sha256"][0], m["call_sha256"][1]);
        let plan = &m["arguments"][0];
        assert_eq!(plan, &m["arguments"][1]);
        let start = a.find("data, flag").unwrap();
        assert_eq!(
            plan[0]["field"]["value"]["get"],
            json!({"base":{"read":[start,start+4]},"key":"title"})
        );
        assert_eq!(plan[1]["branch"]["no"], json!([]));
        assert_eq!(plan[1]["branch"]["yes"][0]["field"]["key"], "extra");
        assert_eq!(plan[2]["field"]["value"]["negate"]["get"]["key"], "end");
        assert_eq!(
            plan[3]["field"]["value"]["call"]["arguments"][0]["literal"],
            r#""button""#
        );
    }
}

#[test]
fn changes_to_slots_order_or_control_never_get_argument_credit() {
    let config = "{a:data.x,b:flag ? other.x : data.y,...(flag ? {c: data.c} : {})}";
    let a = caller(config);
    for edited in [
        config.replace("a:data.x", "a:other.x"),
        config.replace("a:data.x", "a:data.y"),
        config.replace("data.y", "data.x"),
        config.replace("b:flag", "b:!flag"),
        config.replace("...(flag", "...(!flag"),
        config.replace("{c: data.c}", "{c: other.c}"),
        config.replace("other.x : data.y", "data.y : other.x"),
        config.replace(
            "a:data.x,b:flag ? other.x : data.y",
            "b:flag ? other.x : data.y,a:data.x",
        ),
    ] {
        let r = check([VIEW, MOVED], [&a, &caller(&edited)]);
        assert_eq!(r["matches"], json!([]), "{edited}");
    }
    for other in [
        a.replace("data, flag, other", "other, flag, data"),
        a.replace("return create", "{const data=other;return create") + "}",
        a.replace("return create", "data=other;return create"),
    ] {
        let r = check([VIEW, MOVED], [&a, &other]);
        assert_eq!(r["matches"][0]["evaluation"], "paired_values");
        assert!(r["matches"][0].get("arguments").is_none());
    }
}

#[test]
fn opaque_or_over_budget_plans_keep_only_the_conditional_theorem() {
    for value in [
        "unbound",
        "data?.label.name",
        "data?.[flag]",
        "data.fn?.()",
        "data.x++",
        "()=>data",
        "create(other,{...data})",
        "create('div',{key:data.x})",
        "create(other,{},'key')",
        "{get x(){return data.x}}",
        "data.a.b.c.d.e.f.g.h.i.j.k.l.m.n.o.p.q.r.s.t.u.v.w.x.y.z",
    ] {
        let a = caller(&format!("{{title:{value}}}"));
        let r = check([VIEW, MOVED], [&a; 2]);
        assert_eq!(r["matches"][0]["evaluation"], "paired_values", "{value}");
        assert!(r["matches"][0].get("arguments").is_none());
        let b = a.replace("title:", "title: ");
        assert_eq!(check([VIEW, MOVED], [&a, &b])["matches"], json!([]));
    }
    let fields = (0..32)
        .map(|i| format!("x{i}:data.a.b.c.d.e.f.g.h"))
        .collect::<Vec<_>>()
        .join(",");
    let code = caller(&format!("{{{fields}}}"));
    assert_eq!(
        check([VIEW, MOVED], [&code; 2])["matches"][0]["evaluation"],
        "paired_values"
    );
}

#[test]
fn entry_orders_guards_reads_siblings_and_target_factory() {
    let code = format!(
        r#"{PREFIX}import {{get as read}} from "./state";
    export function C(input) {{
        const current = read();
        const active = input.active;
        if (!active) {{return null;}}
        return many("main",{{first: current.title, children:[input.label,
            current.visible ? null : (active && create(View,{{title:current.title}})),late()]}});
    }}"#
    );
    let r = check([VIEW, MOVED], [&code; 2]);
    let m = &r["matches"][0];
    let path = &m["entry"][0];
    assert_eq!(path, &m["entry"][1]);
    assert_eq!(path["export"], "C");
    assert_eq!(path["fragments"], 0);
    let ops = path["actions"].as_array().unwrap();
    let observed: Vec<_> = ops
        .iter()
        .map(|a| {
            let [start, end]: [usize; 2] = serde_json::from_value(a["source"].clone()).unwrap();
            (a["role"].as_str().unwrap(), &code[start..end])
        })
        .collect();
    assert_eq!(
        observed,
        [
            ("declaration", "const current = read();"),
            ("declaration", "const active = input.active;"),
            ("falsy", "!active"),
            ("factory", "many"),
            ("tag", r#""main""#),
            ("field", "current.title"),
            ("element", "input.label"),
            ("falsy", "current.visible"),
            ("truthy", "active"),
            ("factory", "create"),
            ("tag", "View")
        ]
    );
    assert_eq!(
        ops[0]["operation"]["call"]["slot"],
        ops[7]["operation"]["evaluate"]["get"]["base"]["read"]
    );
    assert_eq!(
        ops[1]["operation"]["store"]["slot"],
        ops[8]["operation"]["evaluate"]["read"]
    );
}

#[test]
fn distinguish_fragment_obligations_from_missing_paths() {
    let target = "create(View,{title:data.name})";
    for (expr, role) in [
        (format!("opaque() || {target}"), "falsy"),
        (format!("opaque() ?? {target}"), "nullish"),
        (format!("[first(),{target}]"), "element"),
        (format!("({{x: read(),y:{target}}})"), "field"),
    ] {
        let code = format!("{PREFIX}export function C(data){{const {{x}}=data; return {expr};}}");
        let r = check([VIEW, MOVED], [&code; 2]);
        let entry = &r["matches"][0]["entry"][0];
        assert_eq!(entry["fragments"], 2);
        assert_eq!(entry["actions"][1]["role"], role);
        assert_eq!(entry["actions"][1]["operation"], "fragment");
    }
    for body in [
        format!("return () => {target}"),
        format!("if(data) return {target}; return null;"),
        format!("try {{ return {target} }} finally {{ side() }}"),
        format!("let x = data; return {target}"),
        format!("while(data) break; return {target}"),
        format!("return {target} ?? data"),
        format!("return {target} ? 1 : 2"),
        format!("return opaque({target})"),
        format!("return [...data,{target}]"),
        format!("return ({{[data.key]:{target}}})"),
        format!("return ({{...data,child:{target}}})"),
        format!("return [{}{target}]", "data,".repeat(63)),
    ] {
        let code = format!("{PREFIX}export function C(data){{{body}}}");
        let r = check([VIEW, MOVED], [&code; 2]);
        assert_eq!(r["matches"][0]["evaluation"], "from_bindings", "{body}");
        assert!(r["matches"][0].get("entry").is_none(), "{body}");
    }
}

#[test]
fn never_reuse_entry_for_changed_control_or_deferred_calls() {
    let code = format!(
        "{PREFIX}export function C(data){{if(!data) return null;return create(View,{{title:data.name}})}}"
    );
    let r = check([VIEW, MOVED], [&code, &code.replace("!data", "data")]);
    assert_eq!(r["matches"][0]["evaluation"], "paired_values");
    assert!(r["matches"][0].get("entry").is_none());
    for other in [
        code.replace("export function", "export async function"),
        code.replace("export function", "export function*"),
        code.replace("export function", "function"),
    ] {
        let r = check([VIEW, MOVED], [&other; 2]);
        assert_eq!(r["matches"][0]["evaluation"], "from_bindings");
        assert!(r["matches"][0].get("entry").is_none());
    }
}

#[test]
fn pair_resolved_slots_across_moved_functions_and_imports() {
    let a = format!(
        r#"{PREFIX}import {{ label }} from "./copy";
function handle() {{ return 1 }}
export function Page({{user}},enabled) {{
    const info = user.info;
    return create(View,{{title: enabled ? info.name : label, body: info, action: handle}});
}}"#
    );
    let b = format!(
        "const other = '🌍';\n{}",
        a.replace(
            "export function Page",
            "export function Unrelated() {}\nexport function Page"
        )
    );
    for pair in [[&a, &b], [&b, &a]] {
        let r = check([VIEW, MOVED], pair.map(String::as_str));
        let row = &r["matches"][0];
        assert_eq!(row["evaluation"], "mapped_bindings");
        assert!(row.get("entry").is_none());
        assert_ne!(row["arguments"][0], row["arguments"][1]);
        let slots = row["slot_map"]["pairs"].as_array().unwrap();
        assert_eq!(slots.len(), 4);
        for (item, (kind, name)) in slots.iter().zip([
            ("local", "enabled"),
            ("local", "info"),
            ("import", "label"),
            ("module_function", "handle"),
        ]) {
            assert_eq!(item["kind"], kind);
            assert_ne!(item["slots"][0], item["slots"][1]);
            for (side, src) in pair.iter().enumerate() {
                let [start, end]: [usize; 2] =
                    serde_json::from_value(item["slots"][side].clone()).unwrap();
                assert_eq!(&src[start..end], name);
            }
        }
    }
}

#[test]
fn identical_calls_cannot_justify_changed_binding_origins() {
    let a = format!(
        r#"{PREFIX}import {{ label }} from "./copy";
function handle() {{ return 1 }}
export function Page(user,enabled) {{
    const info = user.info;
    return create(View,{{title: enabled ? info.name : label, action: handle}});
}}"#
    );
    for b in [
        a.replace("./copy", "./evil"),
        a.replace("{ label }", "{ other as label }"),
        a.replace("return 1", "return 2"),
        a.replace("user,enabled", "enabled,user"),
        a.replace("info = user.info", "info = user.data"),
        a.replace("function Page", "function Other"),
        a.replace("return create", "const label = user; return create"),
        format!("{a}\nhandle = other;"),
    ] {
        let r = check([VIEW, MOVED], [&a, &b]);
        let row = &r["matches"][0];
        assert_eq!(row["evaluation"], "paired_values", "{b}");
        assert!(row.get("slot_map").is_none() && row.get("arguments").is_none());
    }
}
#[test]
fn initialize_in_binding_order_with_aliases_and_live_reads() {
    let a = format!(
        r#"{PREFIX}import {{load as useData, label}} from "./state";
export function Page({{url:link, url:again = "東京", unused}}, flag) {{
    const {{name, ok:ready=true}} = useData();
    if (!ready) return null;
    return create(View,{{title:flag?link:again, name, label}});
}}"#
    );
    let report = check([VIEW, MOVED], [&a, &a]);
    let site = &report["matches"][0];
    assert_eq!(site["entry"][0]["fragments"], 1);
    let init = &site["initialization"];
    assert_eq!(init["remaining_fragments"], 0);
    let plan = &init["plans"][0];
    assert_eq!(plan, &init["plans"][1]);
    let params = &plan["parameters"][0]["record"];
    assert_eq!(params[0]["key"], "url");
    assert_eq!(params[1]["key"], "url");
    assert_ne!(params[0]["slot"], params[1]["slot"]);
    assert_eq!(params[1]["fallback"], r#""東京""#);
    assert_eq!(params[2]["key"], "unused");
    assert_eq!(plan["imports"][0]["binding"]["export"], "label");
    let decl = &plan["declarations"][0];
    assert_eq!(decl["call"], json!({"specifier":"./state","export":"load"}));
    assert_eq!(decl["pattern"]["record"][1]["fallback"], "true");
    assert_eq!(
        plan["remainder"],
        json!([decl["source"][1], site["sites"][0]["config"][0]])
    );
}

#[test]
fn incomplete_initialization_keeps_existing_obligations() {
    for params in [
        "x = 0",
        "{x = load()}",
        "{x, ...rest}",
        "{[key]:x}",
        "{a:{x}}",
        "[x]",
        "x,...more",
        "x,a,b,c,d,e,f,g,h,i,j,k,l,m,n,o,p",
    ] {
        let a =
            format!("{PREFIX}export function Page({params}){{return create(View,{{title:x}})}}");
        let report = check([VIEW, MOVED], [&a, &a]);
        let site = &report["matches"][0];
        assert_eq!(site["evaluation"], "from_bindings", "{params}");
        assert!(site.get("initialization").is_none(), "{params}");
    }
    for decl in [
        "const {x,y=unknown()}=load();",
        "const x=load(arg);",
        "const x=load?.();",
        "const first=unknown(); const x=load();",
        "const x=load(); const change=()=>{x=2};",
    ] {
        let a = format!(
            "{PREFIX}import {{load}} from './state';export function Page(data){{{decl}return create(View,{{title:x}})}}"
        );
        let report = check([VIEW, MOVED], [&a, &a]);
        let site = &report["matches"][0];
        assert!(
            site.is_object() && site.get("initialization").is_none(),
            "{decl}"
        );
    }
}

#[test]
fn changed_initializer_cannot_inherit_a_mapped_proof_of_initialization() {
    let a = format!(
        "{PREFIX}import {{load}} from './state';export function Page(){{const x=load();return create(View,{{title:x}})}}"
    );
    let moved = format!("const pad='東京';{a}");
    for (b, expected) in [
        (moved, true),
        (a.replace("./state", "./other"), false),
        (a.replace("{load}", "{other as load}"), false),
    ] {
        let report = check([VIEW, MOVED], [&a, &b]);
        let site = &report["matches"][0];
        assert_eq!(site["evaluation"], "mapped_bindings");
        assert_eq!(site.get("initialization").is_some(), expected);
        assert!(site["initialization"].get("remaining_fragments").is_none());
    }
}
fn with_helper(providers: [&str; 2], extra: Option<&str>) -> Value {
    let caller = format!(
        "{PREFIX}import {{read as load}} from './helper';export function Page(){{const {{title}}=load();return create(View,{{title}})}}"
    );
    let [a, b] = [0, 1].map(|i| {
        let mut fs = files([VIEW, MOVED][i], &caller);
        fs.insert(
            "helper.js".to_owned(),
            ProjectFile {
                path: "helper.js",
                text: Some(providers[i]),
            },
        );
        if let Some(text) = extra {
            fs.insert(
                "helper/index.js".to_owned(),
                ProjectFile {
                    path: "helper/index.js",
                    text: Some(text),
                },
            );
        }
        fs
    });
    let r = json!(prop_links([&a, &b]));
    let init = &r["matches"][0]["initialization"];
    assert_eq!(init["remaining_calls"], 0);
    init["plans"][0]["declarations"][0]["link"].clone()
}

#[test]
fn resolve_exported_functions_and_distinguish_throws_and_literal_mutations() {
    let a = "export function read(){return { title: 1 }}";
    let b = "export function read(){return ({ 'title': 1 })}";
    let link = with_helper([a, b], None);
    assert_eq!(link["linked"]["module"], "helper.js");
    assert_eq!(
        link["linked"]["emitted_sha256"],
        parity_core::sha256(a.as_bytes())
    );
    assert_eq!(
        link["linked"]["body"]["result"]["object"][0]["field"]["value"]["literal"],
        "1"
    );
    for other in [
        "export function read(){throw {title:1}}",
        "export function read(){return {title:2}}",
        "export function read(){return {title:false}}",
    ] {
        assert_eq!(
            with_helper([a, other], None)["unresolved"],
            "different_body"
        );
    }
    assert_eq!(with_helper([a, a], Some(a))["unresolved"], "resolution");
}

#[test]
fn follow_stable_captures_and_check_both_sides_of_guards() {
    let head = "import {use as consume, create} from 'library'; export const state=create(null);";
    let guard =
        "export function read(){const v=consume(state);if(!v)throw new Error('missing');return v}";
    for (code, pointer) in [
        (
            "export function read(){return consume(state)}",
            "/result/call",
        ),
        (
            "export function read(){return consume(state)??undefined}",
            "/result/logical/left/call",
        ),
        (
            "export function read(){return consume(state,1)}",
            "/result/call",
        ),
        (guard, "/guard_error/value/call"),
    ] {
        let source = format!("{head}{code}");
        let link = with_helper([&source; 2], None);
        let body = &link["linked"]["body"];
        let f = body.pointer(pointer).unwrap();
        assert_eq!(f["binding"], json!({"specifier":"library","export":"use"}));
        let capture = head.find("state").unwrap();
        assert_eq!(f["arguments"][0], json!({"read":[capture,capture+5]}));
        if code == guard {
            assert_eq!(body["guard_error"]["message"], "'missing'");
        }
        if code.contains("??") {
            assert_eq!(
                body["result"]["logical"]["right"],
                json!({"global_undefined":{}})
            );
        }
    }
    let valid = format!("{head}{guard}");
    for changed in [
        valid.replace("create(null)", "create(1)"),
        valid.replace("missing", "other"),
        valid.replace("!v", "v"),
        valid.replace("return v", "return state"),
    ] {
        assert!(
            with_helper([&valid, &changed], None)
                .get("unresolved")
                .is_some()
        );
    }
    for expression in [
        valid.replace("library", "./other"),
        valid.replace("library", "../other"),
        valid.replace("const state", "let state"),
        valid.replace("create(null)", "create(read())"),
        valid.replace("consume(state)", "consume?.(state)"),
        valid.replace("!v", "!state"),
        valid.replace("const v", "const Error=1;const v"),
        valid.replace("consume(state)", "consume(...state)"),
        format!(
            "{head}const undefined=1;export function read(){{return consume(state)??undefined}}"
        ),
        format!("{head}export function read(){{const state=1;return consume(state)}}"),
        format!("import './other';{valid}"),
    ] {
        assert_eq!(
            with_helper([&expression; 2], None)["unresolved"],
            "unsupported_provider",
            "{expression}"
        );
    }
}

#[test]
fn reject_indirect_or_mutable_providers_and_effectful_returns() {
    for code in [
        "export {read} from './other'",
        "export function read(){return 1} read=()=>2",
        "export async function read(){return 1}",
        "export function* read(){return 1}",
        "export function read(x=unknown()){return 1}",
        "export function read(){return {get title(){return 1}}}",
        "export function read(){return {title:window.value}}",
        "export function read(){return import('./dynamic')}",
        "export function read(){return eval('1')}",
        "export function read(){return {__proto__:null}}",
        "export function read(){throw new Error('x')}",
    ] {
        assert_eq!(
            with_helper([code; 2], None)["unresolved"],
            "unsupported_provider",
            "{code}"
        );
    }
}

fn named_call(value: &str) -> String {
    format!(
        "import {{use as apply}} from 'library';{}",
        caller(&format!("{{title:{value}}}"))
    )
}

#[test]
fn read_the_live_callee_before_nested_arguments_and_preserve_slot_mapping() {
    let value = "apply(data.title, [flag && other.x, flag || apply(data), flag ?? false])";
    let a = named_call(value);
    let b = named_call(&value.replace("data.title", "data['title']"));
    let moved = format!("const padding = 1;{a}");
    for (other, mode) in [(&b, "from_bindings"), (&moved, "mapped_bindings")] {
        let r = check([VIEW, MOVED], [&a, other]);
        let row = &r["matches"][0];
        assert_eq!(row["evaluation"], mode);
        assert_eq!(row["assumed_expression_calls"], 2);
        let call = &row["arguments"][0][0]["field"]["value"]["call"];
        assert_eq!(
            call["binding"],
            json!({"specifier":"library","export":"use"})
        );
        assert_eq!(
            call["slot"],
            row["initialization"]["plans"][0]["imports"][0]["slot"]
        );
        let list = &call["arguments"][1]["array"];
        for (item, op) in list
            .as_array()
            .unwrap()
            .iter()
            .zip(["and", "or", "nullish"])
        {
            assert_eq!(item["logical"]["op"], op);
        }
        assert_eq!(list[1]["logical"]["right"]["call"]["slot"], call["slot"]);
    }
    for changed in [
        value.replace("&&", "||"),
        value.replace("??", "||"),
        value.replace("other.x", "data.x"),
        value.replace("flag ?? false", "false ?? flag"),
        value
            .replace("data.title, [", "[ ")
            .replace("])", "],data.title)"),
    ] {
        assert_eq!(
            check([VIEW, MOVED], [&a, &named_call(&changed)])["matches"],
            json!([])
        );
    }
    for changed in [
        a.replace("library", "another"),
        a.replace("use as", "get as"),
    ] {
        assert_eq!(
            check([VIEW, MOVED], [&a, &changed])["matches"][0]["evaluation"],
            "paired_values"
        );
    }
}

#[test]
fn unsupported_argument_evaluation_never_receives_binding_evidence() {
    for value in [
        "apply?.(data)",
        "apply(...data)",
        "apply?.call(data)",
        "apply(data,...other)",
        "apply([data,,])",
        "apply([...data])",
        "apply(data?.x.y)",
        "apply()",
        "apply(1,2,3,4,5,6,7,8,9)",
        "apply(data) && unknown",
        "data[flag](flag)",
        &format!("apply([{}])", "1,".repeat(33)),
    ] {
        let source = named_call(value);
        let r = check([VIEW, MOVED], [&source; 2]);
        assert_eq!(r["matches"][0]["evaluation"], "paired_values", "{value}");
        assert!(r["matches"][0].get("assumed_expression_calls").is_none());
    }
    let shadow = named_call("apply(data)").replace("data, flag, other", "data, flag, apply");
    let r = check([VIEW, MOVED], [&shadow; 2]);
    let row = &r["matches"][0];
    assert_eq!(row["assumed_expression_calls"], 1);
    assert!(row["arguments"][0][0]["field"]["value"]["apply"]["callee"]["read"].is_array());
}

#[test]
fn close_over_slots_in_first_use_order_and_keep_parameters_local() {
    let callback = "function handle(event){return other(data.x,event,data.x)}";
    let source = caller(&format!(
        "{{click:{callback},reset:function(){{void other(flag)}}}}"
    ));
    let moved = format!("const padding='新';{source}");
    for (right, mode) in [(&source, "from_bindings"), (&moved, "mapped_bindings")] {
        let r = check([VIEW, MOVED], [&source, right]);
        let row = &r["matches"][0];
        assert_eq!(row["evaluation"], mode);
        assert_eq!(row["closures"], 2);
        assert_eq!(row["deferred_calls"], 2);
        assert_eq!(row["assumed_expression_calls"], 0);
        let plan = &row["arguments"][0];
        let click = &plan[0]["field"]["value"]["closure"];
        let other = source.find("other)").unwrap();
        let data = source.find("data,").unwrap();
        assert_eq!(
            click["captures"],
            json!([[other, other + 5], [data, data + 4]])
        );
        assert_eq!(click["arity"], 1);
        assert_eq!(click["returns"], true);
        assert_eq!(click["name"], "handle");
        assert_eq!(
            click["code_sha256"],
            parity_core::sha256(callback.as_bytes())
        );
        let get = json!({"get":{"base":{"local":2},"key":"x"}});
        assert_eq!(
            click["body"],
            json!({"invoke":{"index":1,"arguments":[get,{"local":0},get]}})
        );
        let reset = &plan[1]["field"]["value"]["closure"];
        assert_eq!(reset["name"], "reset");
        assert_eq!(reset["returns"], false);
        assert_eq!(reset["arity"], 0);
        assert_eq!(
            row["initialization"]["plans"][0]["parameters"]
                .as_array()
                .unwrap()
                .len(),
            3
        );
    }
}

#[test]
fn changed_callbacks_and_shadowed_bindings_do_not_inherit_proofs() {
    let code = caller("{onClick:function submit(data){return other(data,flag)}}");
    let r = check([VIEW, MOVED], [&code; 2]);
    let f = &r["matches"][0]["arguments"][0][0]["field"]["value"]["closure"];
    assert_eq!(f["captures"].as_array().unwrap().len(), 2);
    assert_eq!(
        f["body"]["invoke"]["arguments"],
        json!([{"local":0},{"local":2}])
    );
    for edited in [
        code.replace("submit", "changed"),
        code.replace("return other", "void other"),
        code.replace("data,flag", "flag,data"),
        code.replace("other(data", "flag(data"),
        code.replace("submit(data)", "submit(data,unused)"),
    ] {
        assert_eq!(check([VIEW, MOVED], [&code, &edited])["matches"], json!([]));
    }
    for edited in [
        code.replace("data, flag, other", "data, other, flag"),
        code.replace("return create", "flag = data; return create"),
    ] {
        assert_eq!(
            check([VIEW, MOVED], [&code, &edited])["matches"][0]["evaluation"],
            "paired_values"
        );
    }
}

#[test]
fn reject_unsupported_closure_environment_and_invocation_semantics() {
    for value in [
        "async function(){return data}",
        "function*(){yield data}",
        "function self(){return self()}",
        "function(){return arguments[0]}",
        "function(){return this.x}",
        "function(){return new.target}",
        "function(){return data.fn?.()}",
        "function(){return free()}",
        "function(){return other?.()}",
        "function(){other(...data)}",
        "function(){return {nested:function(){return data}}}",
        "function(){data = flag}",
        "function(){return data++}",
        "function(...args){return args}",
        "function({x}){return x}",
        "function(x=data){return x}",
        "function(a,b,c,d,e,f,g,h,i){return a}",
        "function(){other(data);other(flag)}",
        "function(){return function(){return flag}}",
        "function(){return other(1,2,3,4,5,6,7,8,9)}",
        "()=>other(data)",
        &format!("function(){{{}return flag}}", " ".repeat(4096)),
    ] {
        let code = caller(&format!("{{onClick:{value}}}"));
        let r = check([VIEW, MOVED], [&code; 2]);
        assert_eq!(r["matches"][0]["evaluation"], "paired_values", "{value}");
        assert!(r["matches"][0].get("closures").is_none());
    }
    let keys = (0..17)
        .map(|i| format!("a{i}"))
        .collect::<Vec<_>>()
        .join(",");
    let code = format!(
        "{PREFIX}export function C({keys}){{return create(View,{{run:function(){{return [{keys}]}}}})}}"
    );
    assert_eq!(
        check([VIEW, MOVED], [&code; 2])["matches"][0]["evaluation"],
        "paired_values"
    );
}
#[test]
fn prove_reaching_definitions_across_changed_frames() {
    let a = format!(
        r#"{PREFIX}import {{read}} from "./state";
        export function Page({{user: data, enabled = true}}, save) {{
            const name = read(data.name);
            if (!enabled) return null;
            const label = name.text;
            return data.ok && create(View,{{title:label, onClick:function(){{return save(label)}}}});
        }}"#
    );
    let b = a
        .replace("user: data, enabled = true", "user: data, enabled = true,")
        .replace("name = read(data.name)", r#"first = read(data["name"])"#)
        .replace("name.text", "first.text");
    for pair in [[&a, &b], [&b, &a]] {
        let r = check([VIEW, MOVED], pair.map(String::as_str));
        let row = &r["matches"][0];
        assert_eq!(row["evaluation"], "caller_flow");
        assert_eq!(row["assumed_expression_calls"], 1);
        assert_eq!(row["deferred_calls"], 1);
        assert_eq!(row["entry"][0]["fragments"], 0);
        let actions = row["entry"][0]["actions"].as_array().unwrap();
        let roles: Vec<_> = actions
            .iter()
            .map(|x| x["role"].as_str().unwrap())
            .collect();
        assert_eq!(
            roles,
            [
                "declaration",
                "falsy",
                "declaration",
                "truthy",
                "factory",
                "tag"
            ]
        );
        assert_eq!(
            row["flow"][0]["parameters"][0]["record"][1]["fallback"],
            "true"
        );
        assert_eq!(row["flow"][0]["imports"][0]["binding"]["export"], "read");
        assert_ne!(row["arguments"][0], row["arguments"][1]);
        assert_eq!(
            row["arguments"][0][1]["field"]["value"]["closure"]["captures"][1],
            actions[2]["operation"]["store"]["slot"]
        );
    }
    for edited in [
        b.replace("user: data", "other: data"),
        b.replace("enabled = true", "enabled = false"),
        b.replace("!enabled", "enabled"),
        b.replace("data.ok &&", "data.ok ||"),
        b.replace("./state", "./other"),
        b.replace("{read}", "{other as read}"),
        b.replace("first.text", "first.other"),
        b.replace("first.text", "label.text"),
        b.replace("if (!enabled)", "const extra = data.value; if (!enabled)"),
        b.replace("if (!enabled)", "data = save; if (!enabled)"),
        b.replace("first.text", "save.text"),
        b.replace("first.text", "data.text"),
        b.replace("const label", "const extra = unknown(); const label"),
        b.replace("function Page", "async function Page"),
    ] {
        let result = check([VIEW, MOVED], [&a, &edited]);
        let site = &result["matches"][0];
        assert_eq!(site["evaluation"], "paired_values", "{edited}");
        assert!(site.get("flow").is_none());
    }
}

#[test]
fn reject_flow_through_uninitialized_or_unmodeled_values() {
    for stmt in [
        "const title = title;",
        "const title = data; const ignored = ignored;",
        "const title = data; const ignored = opaque(data);",
        "const {title} = data;",
        "const title = data; const unused = eval('data');",
        "const title = data; if(data) data.x++;",
    ] {
        let code =
            format!("{PREFIX}export function Page(data){{{stmt} return create(View,{{title}})}}");
        let r = check([VIEW, MOVED], [&code; 2]);
        assert!(r["matches"][0].get("flow").is_none(), "{stmt}");
    }
}

#[test]
fn charge_long_caller_literals_by_utf8_bytes() {
    let code = |text: &str| caller(&format!(r#"{{title:"{text}"}}"#));
    for (n, yes) in [(511, true), (512, false)] {
        let src = code(&"é".repeat(n));
        let r = check([VIEW, MOVED], [&src; 2]);
        assert_eq!(r["matches"][0].get("flow").is_some(), yes);
    }
    let item = format!(r#""{}""#, "x".repeat(1022));
    let fields = vec![format!("[{item},{item}]"); 29].join(",");
    let src = caller(&format!("{{title:[{fields}]}}"));
    assert_eq!(
        check([VIEW, MOVED], [&src; 2])["matches"][0]["evaluation"],
        "paired_values"
    );
}
#[test]
fn iterate_const_bindings_in_source_order() {
    let src = |stmt: &str| {
        format!("{PREFIX}export function Page(data){{{stmt} return create(View,{{title}})}}")
    };
    let a = src("const [first,,title] = data;");
    let b = src("const [unused,,title] = data;");
    let pair = check([VIEW, MOVED], [&a, &b]);
    let row = &pair["matches"][0];
    assert!(row["flow"].is_array());
    let op = &row["entry"][0]["actions"][0]["operation"]["iterate"];
    assert_eq!(op["slots"].as_array().unwrap().len(), 3);
    assert!(op["slots"][1].is_null());
    assert_eq!(
        op["slots"][2],
        row["arguments"][0][0]["field"]["value"]["read"]
    );
    assert_eq!(
        op["value"]["read"],
        row["flow"][0]["parameters"][0]["single"]
    );
    for change in [
        "[first,title]",
        "[,first,title]",
        "[title,,first]",
        "[first,,title,extra]",
    ] {
        let edit = src(&format!("const {change} = data;"));
        assert!(
            check([VIEW, MOVED], [&a, &edit])["matches"][0]
                .get("flow")
                .is_none()
        );
    }
    for stmt in [
        "const [title = 1] = data;",
        "const [title,...rest] = data;",
        "const [[title]] = data;",
        "const [{title}] = data;",
        "const [title] = title;",
        "const [title] = later; const later = data;",
        "const [,,,,,,,,,,,,,,,,title] = data;",
    ] {
        let code = src(stmt);
        assert!(
            check([VIEW, MOVED], [&code; 2])["matches"][0]
                .get("flow")
                .is_none(),
            "{stmt}"
        );
    }
    for stmt in [
        "const [] = data; const title = data;",
        "const [,,,,,,,,,,,,,,,title] = data;",
    ] {
        let code = src(stmt);
        assert!(
            check([VIEW, MOVED], [&code; 2])["matches"][0]["flow"].is_array(),
            "{stmt}"
        );
    }
}

#[test]
fn allocate_stable_declarations_before_executing_statements() {
    let src = |decl: &str| {
        format!(
            "{PREFIX}export function Page(data){{const title = show; {decl} return create(View,{{title}})}}"
        )
    };
    let code = src("async function show(x){await display(data,x)} function other(){}");
    let result = check([VIEW, MOVED], [&code; 2]);
    let row = &result["matches"][0];
    let actions = &row["entry"][0]["actions"];
    let first = &actions[0]["operation"]["hoist"];
    assert!(row["flow"].is_array());
    assert!(row.get("initialization").is_none());
    assert_eq!(first["name"], "show");
    assert_eq!(first["asynchronous"], true);
    assert_eq!(first["arity"], 1);
    assert_eq!(actions[1]["operation"]["hoist"]["name"], "other");
    assert_eq!(
        actions[2]["operation"]["store"]["value"]["read"],
        first["slot"]
    );
    for edit in [
        code.replace("display", "update"),
        code.replace("Page(data)", "Page(x)"),
        code.replace("async function", "function"),
    ] {
        let r = check([VIEW, MOVED], [&code, &edit]);
        assert!(r["matches"][0].get("flow").is_none());
        assert!(r["matches"][0].get("entry").is_none());
    }
    for decl in [
        "function* show(){}",
        "function show(x = data){}",
        "function show(...xs){}",
        "function show(){show = data}",
        "function show(){} function show(){}",
        "if(data){function show(){}}",
        "function show(){} const x = show(data);",
    ] {
        let code = src(decl);
        let result = check([VIEW, MOVED], [&code; 2]);
        assert!(result["matches"][0].get("flow").is_none(), "{decl}");
    }
}
#[test]
fn link_hoisted_environments_across_changed_frames() {
    let code = format!(
        r#"{PREFIX}import {{send}} from "./api";
        export function Page(data, user) {{
            const handler = submit;
            async function submit(event) {{
                const read = user => send(user, detail, event, data, location);
                return read(event);
            }}
            const [title,,detail] = data;
            return create(View,{{title,onClick:handler}});
        }}"#
    );
    let moved = code.replace("Page(data, user)", "Page(data, ignored)");
    for pair in [[&code, &moved], [&moved, &code]] {
        let result = check([VIEW, MOVED], pair.map(String::as_str));
        let row = &result["matches"][0];
        assert_eq!(row["evaluation"], "caller_flow");
        assert!(row["flow"].is_array());
        let layout = &row["capture_layout"][0];
        let f = &layout["functions"][0];
        let caps = f["captures"].as_array().unwrap();
        assert_eq!(caps.len(), 4);
        assert_eq!(
            caps[0]["target"]["imported"],
            json!({"specifier":"./api","export":"send"})
        );
        assert_eq!(
            caps[1]["target"]["local"],
            row["entry"][0]["actions"][2]["operation"]["iterate"]["slots"][2]
        );
        assert_eq!(
            caps[2]["target"]["local"],
            row["flow"][0]["parameters"][0]["single"]
        );
        assert_eq!(caps[3]["target"], "global");
        assert_eq!(layout["locals"][0]["kind"], "constant");
        assert_eq!(layout["locals"][1]["kind"], "parameter");
        assert_eq!(row["entry"][0]["actions"][0]["operation"]["hoist"], *f);
        assert_ne!(
            layout["functions"][0]["slot"],
            row["capture_layout"][1]["functions"][0]["slot"]
        );
    }
    for changed in [
        code.replace("data, user", "user, data"),
        code.replace("data, user", "data, location"),
        code.replace("title,,detail", "detail,,title"),
        code.replace("./api", "./other"),
        code.replace("{send}", "{other as send}"),
        code.replace(" = data;", " = user;"),
        code.replace("return read", "throw read"),
        code.replace("return read", "data = event; return read"),
        code.replace("import {send}", "import send"),
    ] {
        let r = check([VIEW, MOVED], [&code, &changed]);
        let row = &r["matches"][0];
        assert!(row.is_object(), "{changed}");
        assert!(row.get("capture_layout").is_none(), "{changed}");
        assert!(row.get("flow").is_none(), "{changed}");
    }
}

#[test]
fn separate_recursive_capture_edges_from_execution() {
    let src = |before: &str| {
        format!(
            "{PREFIX}export function Page(data){{function first(x){{return x ? second(x) : first(data)}} function second(y){{return first(y)}} {before} return create(View,{{title:first}})}}"
        )
    };
    let code = src("");
    let r = check([VIEW, MOVED], [&code; 2]);
    let row = &r["matches"][0];
    let fs = &row["capture_layout"][0]["functions"];
    assert!(row["flow"].is_array());
    assert_eq!(fs[0]["captures"][0]["target"]["local"], fs[1]["slot"]);
    assert_eq!(fs[0]["captures"][1]["target"]["local"], fs[0]["slot"]);
    assert_eq!(fs[1]["captures"][0]["target"]["local"], fs[0]["slot"]);
    for step in ["const z = first(data);", "opaque(data);", "const z = z;"] {
        let changed = src(step);
        let r = check([VIEW, MOVED], [&changed; 2]);
        assert!(r["matches"][0]["capture_layout"].is_array());
        assert!(r["matches"][0].get("flow").is_none());
    }
}

#[test]
fn reject_unstable_implicit_and_over_budget_captures() {
    let src = |expr: &str| {
        format!(
            "{PREFIX}export function Page(data){{function first(){{return {expr}}} return create(View,{{title:first}})}}"
        )
    };
    for expr in [
        "arguments[0]",
        "external = data",
        "data++",
        "(() => arguments)()",
    ] {
        let code = src(expr);
        let r = check([VIEW, MOVED], [&code; 2]);
        let row = &r["matches"][0];
        assert!(row.get("capture_layout").is_none(), "{expr}");
        assert!(row.get("entry").is_none());
        assert!(row.get("flow").is_none());
    }
    for (n, valid) in [(64, true), (65, false)] {
        let names = (0..n)
            .map(|i| format!("v{i}"))
            .collect::<Vec<_>>()
            .join(",");
        let code = src(&format!("[{names}]"));
        let r = check([VIEW, MOVED], [&code; 2]);
        assert_eq!(r["matches"][0]["capture_layout"].is_array(), valid);
        assert_eq!(r["matches"][0]["flow"].is_array(), valid);
    }
}

#[test]
fn lower_ordered_operations_without_assuming_intrinsics() {
    for (value, expected, coercions, calls) in [
        ("data?.x === flag", "strict_equal", 0, 0),
        ("data.x !== flag", "strict_not_equal", 0, 0),
        ("data[flag]", "computed_get", 1, 0),
        ("data > flag", "greater_than", 1, 0),
        ("data * flag", "multiply", 1, 0),
        ("data / flag", "divide", 1, 0),
        ("data + flag", "add", 1, 0),
    ] {
        let code = caller(&format!("{{title:{value}}}"));
        let result = check([VIEW, MOVED], [&code; 2]);
        let row = &result["matches"][0];
        assert_eq!(
            row["arguments"][0][0]["field"]["value"]["binary"]["op"],
            expected
        );
        assert_eq!(row["assumed_coercions"], coercions);
        assert_eq!(row["assumed_expression_calls"], calls);
    }
    let code = caller(
        "{title:`é${data?.x}\\n${flag}`,run:data.method(other(flag)),value:Boolean(flag),math:Math.round(flag)}",
    );
    let moved = format!("const shift=1;{code}");
    let result = check([VIEW, MOVED], [&code, &moved]);
    let row = &result["matches"][0];
    assert_eq!(row["evaluation"], "mapped_bindings");
    let args = &row["arguments"][0];
    let t = &args[0]["field"]["value"]["template"];
    assert_eq!(t["parts"][0]["tail"], "\n");
    assert_eq!(t["parts"][0]["value"]["optional_get"]["key"], "x");
    let m = &args[1]["field"]["value"]["method"];
    assert!(m["receiver"]["read"].is_array());
    assert!(m["arguments"][0]["apply"]["callee"]["read"].is_array());
    assert_eq!(
        args[2]["field"]["value"]["apply"]["callee"],
        json!({"global_boolean":{}})
    );
    assert_eq!(
        args[3]["field"]["value"]["method"]["receiver"],
        json!({"global_math":{}})
    );
    assert_eq!(row["assumed_expression_calls"], 4);
    assert_eq!(row["assumed_coercions"], 2);
}

#[test]
fn preserve_distinct_observations_and_abrupt_paths() {
    for (a, b) in [
        ("data===flag", "data!==flag"),
        ("data===flag", "flag===data"),
        ("data?.x", "data.x"),
        ("flag.method(data)", "data.method(flag)"),
        ("data.method()", "(0,data.method)()"),
        ("data[flag]", "data.flag"),
        ("Boolean(flag)", "!!flag"),
        ("Math.round(data)", "Math.floor(data)"),
        ("`a${data}b${flag}`", "`a${flag}b${data}`"),
        ("`a${data}`", "`b${data}`"),
        (
            "function cb(){other(data);other(flag)}",
            "function cb(){other(flag);other(data)}",
        ),
    ] {
        let code = |x: &str| caller(&format!("{{title:{x}}}"));
        assert_eq!(
            check([VIEW, MOVED], [&code(a), &code(b)])["matches"],
            json!([]),
            "{a}"
        );
    }
    for unsupported in [
        "data==flag",
        "data?.x.y",
        "data?.(flag)",
        "other`a${flag}`",
        "eval(data)",
        "data[flag]()",
        "unknown(flag)",
        "data.fn(...other)",
        "({get a(){return 1}})",
        "({run(){return super.x}})",
    ] {
        let code = caller(&format!("{{title:{unsupported}}}"));
        let r = check([VIEW, MOVED], [&code; 2]);
        if let Some(row) = r["matches"].get(0) {
            assert_eq!(row["sites"][0]["config_lowered"], false, "{unsupported}");
            assert_eq!(row["evaluation"], "paired_values");
        }
    }
}

#[test]
fn distinguish_deferred_calls_from_allocation_only_and_live_reads() {
    let code = caller(
        "{run:flag ? function play(){data.go(other())}:function stop(){void other()},work:function save(){other(data);other(flag)},options:{select(){other(flag)}},job:async function start(){await other(data)}}",
    );
    let result = check([VIEW, MOVED], [&code; 2]);
    let row = &result["matches"][0];
    assert_eq!(row["closures"], 2);
    assert_eq!(row["deferred_calls"], 3);
    assert_eq!(row["allocation_only"], 3);
    assert_eq!(row["assumed_expression_calls"], 0);
    let args = &row["arguments"][0];
    let allocation = &args[1]["field"]["value"]["allocation"];
    assert_eq!(allocation["captures"].as_array().unwrap().len(), 3);
    assert_eq!(
        args[2]["field"]["value"]["object"][0]["field"]["value"]["allocation"]["method"],
        true
    );
    assert_eq!(
        args[3]["field"]["value"]["allocation"]["asynchronous"],
        true
    );
    let code = caller("{title:live}").replace(
        "return create",
        "let live=data; if(flag)live=other;return create",
    );
    let result = check([VIEW, MOVED], [&code; 2]);
    let row = &result["matches"][0];
    assert_eq!(row["evaluation"], "from_bindings");
    assert!(row.get("flow").is_none() && row.get("initialization").is_none());
}

#[test]
fn preserve_expression_statements_and_live_initializer_calls() {
    let src = format!(
        r#"{PREFIX}import {{useEffect, read}} from "hooks";
export function Page(data){{
    const state = read();
    data.ready && data.notify(state);
    useEffect(function watch(){{data.changed(state);}}, [state]);
    if (!state) return null;
    return {CALL};
}}"#
    );
    let moved = src.replace("function Page", "function  Page");
    let report = check([VIEW, MOVED], [&src, &moved]);
    let row = &report["matches"][0];
    assert!(row["flow"].is_array());
    assert!(row.get("flow_blocker").is_none());
    let actions = &row["entry"][0]["actions"];
    assert_eq!(
        actions[0]["operation"]["call"]["callee"]["read"],
        row["flow"][0]["imports"][0]["slot"]
    );
    assert_eq!(actions[1]["role"], "effect");
    assert!(actions[1]["operation"]["evaluate"]["logical"].is_object());
    assert_eq!(actions[2]["role"], "effect");
    assert_eq!(actions[3]["role"], "falsy");
    assert_eq!(row["assumed_expression_calls"], 2);
    for changed in [
        moved.replace("data.notify", "data.log"),
        moved.replace("data.changed", "data.updated"),
        moved.replace("data.ready &&", "data.ready ||"),
        moved.replace("hooks", "other"),
        moved.replace("read();", "read(); read();"),
        moved.replace("data.ready && data.notify(state);", ""),
        moved.replace("read();", "read;"),
    ] {
        let result = check([VIEW, MOVED], [&src, &changed]);
        let m = &result["matches"][0];
        assert!(m.get("flow").is_none(), "{changed}");
        assert!(m["flow_blocker"].is_string());
    }
}

#[test]
fn record_the_first_path_barrier_and_keep_fragments_out_of_flow() {
    let src = |stmt: &str| format!("{PREFIX}export function Page(data){{{stmt}return {CALL};}}");
    let side = src("while(data) break;");
    let report = check([VIEW, MOVED], [&side; 2]);
    let m = &report["matches"][0];
    assert_eq!(m["flow_blocker"], "missing_entry");
    let status = &m["sites"][0]["entry_status"];
    assert_eq!(status["kind"], "unsupported_statement");
    let start = side.find("while").unwrap();
    assert_eq!(
        status["source"],
        json!([start, start + "while(data) break;".len()])
    );
    let unresolved = src("unknown(data);");
    let report = check([VIEW, MOVED], [&unresolved; 2]);
    assert_eq!(report["matches"][0]["flow_blocker"], "missing_inputs");
    let fragment = src("data.value++;");
    let report = check([VIEW, MOVED], [&fragment; 2]);
    let m = &report["matches"][0];
    assert_eq!(m["flow_blocker"], "fragment");
    assert_eq!(m["entry"][0]["actions"][0]["operation"], "fragment");
    assert_eq!(m["entry"][0]["fragments"], 1);
    assert!(m.get("flow").is_none());
}

#[test]
fn compare_hoisted_captures_by_stable_module_origin() {
    let src = format!(
        "{PREFIX}const [head, tail] = items; function format(x){{return x}}
    export function Page(data){{function pick(){{return format(tail)}}return {CALL}}}"
    );
    let moved = src.replace("const [", "const extra = 0; const [");
    let report = check([VIEW, MOVED], [&src, &moved]);
    let m = &report["matches"][0];
    assert!(m["flow"].is_array());
    let captures = &m["capture_layout"][0]["functions"][0]["captures"];
    assert_eq!(captures[0]["target"]["module"]["offset"], "function ".len());
    assert_eq!(
        captures[1]["target"]["module"]["offset"],
        "const [head, ".len()
    );
    for changed in [
        moved.replace("items", "others"),
        moved.replace("head, tail", "tail, head"),
        moved.replace("return x", "return 0"),
        moved.replace("const [", "let ["),
        moved.replace(
            "export function Page",
            "format = other; export function Page",
        ),
        moved.replace("Page(data)", "Page(data, tail)"),
    ] {
        let report = check([VIEW, MOVED], [&src, &changed]);
        let row = &report["matches"][0];
        assert!(row.get("capture_layout").is_none(), "{changed}");
        assert!(row.get("flow").is_none());
    }
}
