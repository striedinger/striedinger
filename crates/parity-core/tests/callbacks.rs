use parity_core::callback_equivalence;

fn matched(before: &str, after: &str) -> bool {
    callback_equivalence([before, after]).unwrap().is_some()
}

#[test]
fn paired_function_arguments_allow_only_a_terminal_completion_edit() {
    for body in [
        "",
        "notify(x);",
        "if (x) return -0;",
        "if (x) throw x;",
        "try { x.run(); } finally { close(); }",
        "return x;",
        "const message='😀';send(message);",
    ] {
        let code = |tail: &str| {
            format!("export function register(p){{p.catch(function receive(x){{{body}{tail}}});}}")
        };
        for tail in ["return;", "return undefined;"] {
            assert!(matched(&code(tail), &code("")), "{body:?} {tail:?}");
            assert!(matched(&code(""), &code(tail)));
        }
        assert!(!matched(&code(""), &code("")));
        for tail in [
            "return false;",
            "return 0;",
            "return null;",
            "return void x.value;",
            "return this;",
            "return undefined();",
            "return\nundefined;",
        ] {
            assert!(!matched(&code(tail), &code("")));
        }
    }
}

#[test]
fn shadowing_and_other_function_forms_are_not_ordinary_global_reads() {
    for code in [
        "const undefined=1;use(function(){return undefined;});",
        "import {value as undefined} from './dep';use(function(){return undefined;});",
        "function wrap(undefined){use(function(){return undefined;});}",
        "use(function undefined(){return undefined;});",
        "use(function(undefined){return undefined;});",
        "use(function(){let undefined=1;return undefined;});",
        "try{run()}catch(undefined){use(function(){return undefined;});}",
        "use(async function(){return undefined;});",
        "use(function*(){return undefined;});",
        "use(async function*(){return undefined;});",
        "use(()=>{return undefined;});",
        "use({run(){return undefined;}});",
        "use(function(){eval('opaque');return undefined;});",
        "use(function(){using a=handle;return undefined;});",
        "use(function(){try{return 1;}finally{return undefined;}});",
        "use(function(){if(flag)return undefined;send();});",
        "use(function(){return undefined;},function(){return undefined;});",
        "use('function f(){return undefined;}');",
    ] {
        assert!(
            !matched(code, &code.replace("return undefined;", "")),
            "{code}"
        );
    }
}

#[test]
fn simultaneous_changes_to_registration_or_module_cannot_hide_in_the_edit() {
    let left = "init(); use(p,function ok(x){send(x);return undefined;}); done();";
    for right in [
        "init(1); use(p,function ok(x){send(x);}); done();",
        "init(); use(q,function ok(x){send(x);}); done();",
        "init(); use(p,function ok(x){send(x);}); fail();",
        "init(); use(p,function ok(x){send(y);}); done();",
        "init(); use(p,function no(x){send(x);}); done();",
        "init(); use(p,function ok(x){send(x);}); done();throw 1;",
    ] {
        assert!(!matched(left, right));
    }
    assert!(callback_equivalence([left, "use(function(){"]).is_err());
    assert!(callback_equivalence([left, &"x".repeat(65537)]).is_err());
}

#[test]
fn binding_composition_requires_a_complete_two_sided_reconstruction() {
    let left = "const {a}=o;p.catch(function f({b,}){if(a)use(b);return undefined;});const {c,}=q;";
    let right = "const {a,}=o;p.catch(function f({b}){if(a)use(b);});const {c}=q;";
    assert!(matched(left, right));
    assert!(matched(right, left));
    for changed in [
        right.replace("{a,}", "{z,}"),
        right.replace("use(b)", "use(a)"),
        right.replace("p.catch", "p.then"),
        right.replace("{c}", "{d}"),
        right.replace("use(b)", "use(b,)"),
        right.replace("if(a)", "if(!a)"),
    ] {
        assert!(!matched(left, &changed));
    }
    let shadow = |text: &str| format!("function wrap(undefined){{{text}}}");
    assert!(!matched(&shadow(left), &shadow(right)));
}
