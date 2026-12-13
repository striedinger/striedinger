use parity_core::script_pair;

const RAW: &str = r#"import {jsx as make} from "react/jsx-runtime";
export function Data({value}) {
  return make("script",{type:"application/ld+json",dangerouslySetInnerHTML:{
    __html:JSON.stringify(value).replaceAll("<","\\u003c")
  }});
}"#;
const CHILD: &str = r#"import {jsx as render} from "react/jsx-runtime";
export function Data({value:item}) {
  return render("script",{type:"application/ld+json",children:JSON.stringify(item).replaceAll("<","\\u003c")});
}"#;

#[test]
fn aliases_and_both_directions() {
    for pair in [[RAW, CHILD], [CHILD, RAW]] {
        assert!(script_pair(pair).unwrap().is_some());
    }
    assert!(script_pair([RAW, RAW]).unwrap().is_none());
}

#[test]
fn reject_opaque_effects_and_ambiguous_bindings() {
    for (from, to) in [
        ("{value:item}", "{value:item=1}"),
        ("{value:item}", "{value:item,...rest}"),
        ("{value:item}", "{other:item}"),
        ("{value:item}", "{[key()]:item}"),
        ("{value:item}", "{value:item, JSON}"),
        ("function Data", "function JSON"),
        ("function Data", "async function Data"),
        ("function Data", "function Other"),
        ("return render", "sideEffect();return render"),
        ("return render", "return render?."),
        ("jsx as", "jsxs as"),
        ("react/jsx-runtime", "custom/jsx-runtime"),
        ("application/ld+json", "module"),
        ("type:", "key:42,type:"),
        ("type:", "get extra(){return 1},type:"),
        ("type:", "children:other(),type:"),
        ("type:", "...props,type:"),
        ("children:", "[key()]:"),
        ("script\"", "style\""),
        ("JSON.stringify(item)", "JSON.stringify(item,null,2)"),
        ("JSON.stringify(item)", "JSON.stringify(...item)"),
        ("JSON.stringify(item)", "JSON?.stringify(item)"),
        ("JSON.stringify(item)", "JSON.stringify(globalThis.item)"),
        ("JSON.stringify(item)", "JSON.stringify((log(),item))"),
        ("replaceAll", "replace"),
        ("replaceAll", "replaceAll?."),
        ("<", ">"),
        (r"\\u003c", r"\u003c"),
        (r"\\u003c", "$&"),
        (r"\\u003c", r"\\u003C"),
    ] {
        let edited = CHILD.replace(from, to);
        assert_ne!(edited, CHILD);
        assert!(script_pair([RAW, &edited]).unwrap().is_none(), "{edited}");
    }
    for key in [
        "...extra,__html",
        "__html:log(),__html",
        "inner",
        "['__html']",
    ] {
        let edited = RAW.replace("__html", key);
        assert!(script_pair([&edited, CHILD]).unwrap().is_none(), "{edited}");
    }
}

#[test]
fn reject_shadowed_json_even_in_identical_exports() {
    let [a, b] = [RAW, CHILD].map(|s| s.replace("function Data", "function JSON"));
    assert!(script_pair([&a, &b]).unwrap().is_none());
}
