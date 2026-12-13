use parity_core::discarded_returns;

fn accepted(pair: [&str; 2]) -> bool {
    discarded_returns(pair).unwrap().is_some()
}

fn pair(template: &str) -> [String; 2] {
    ["", "\n  return x;"].map(|tail| template.replace("TAIL", tail))
}

#[test]
fn private_mutual_recursion_keeps_the_order_of_calls_and_effects() {
    let sides = pair(
        "function f(x){ if(x.next) g(x.next); x.finish();TAIL }\nfunction g(x){ f(x);TAIL }\nexport function start(y){ f(y); return y; }",
    );
    let [a, b] = sides.each_ref().map(String::as_str);
    for (i, sources) in [[b, a], [a, b]].into_iter().enumerate() {
        let result = discarded_returns(sources).unwrap().unwrap();
        assert_eq!(result.return_side, i);
    }
    assert!(!accepted([a, &b.replace("finish", "start")]));
    assert!(!accepted([a, &b.replace("return y", "throw y")]));
    assert!(!accepted([a, &b.replace("return x;", "return x.value;")]));
}

#[test]
fn reject_access_to_the_function_or_its_normal_completion() {
    for client in [
        "export {f as view};",
        "export default f;",
        "export const other=f;",
        "export const read=()=>f(1);",
        "async function read(){await f(1)}",
        "const v=f(0);",
        "const t={f};",
        "new f(1);",
        "f(f);",
        "f.call(null,0);",
        "f?.(0);",
        "if(f(1)) stop();",
        "throw f(1);",
        "publish(f(1));",
        "log(()=>f);",
        "(()=>eval('f(1)'))();",
        r"function inner(){\u0065val('f(1)')}",
        "f=other;",
        "({f}=o);",
        "function g(){return f(0)}",
        "f(1) && run();",
        "use({[f]:1});",
        "const t=class { [f](){} };",
        "function g(x=f){return x;}",
        "const leak=()=>({f});",
        "f(0), f(1);",
        "void f(0);",
    ] {
        let sides = pair(&format!("function f(x){{ effect(x);TAIL }} f(0); {client}"));
        assert!(!accepted(sides.each_ref().map(String::as_str)), "{client}");
    }
}

#[test]
fn reject_unsafe_declarations_and_tails() {
    for template in [
        "export function f(x){ go();TAIL }",
        "export default function f(x){ go();TAIL }",
        "async function f(x){ go();TAIL }",
        "function* f(x){ go();TAIL }",
        "function f({x}){ go();TAIL }",
        "function f(...x){ go();TAIL }",
        "function f(x=effect()){ go();TAIL }",
        "function f(x){ x=other;TAIL }",
        "function f(x){ eval('x');TAIL }",
        "function f(y){ go();TAIL }",
        "function f(x){ go();TAIL later(); }",
        "function f(x){ if(yes){ go();TAIL } }",
        "function f(x){ try { go();TAIL } finally { done(); } }",
        "const f=function(x){ go();TAIL };",
    ] {
        let sides = pair(&format!("{template} f(0);"));
        assert!(
            !accepted(sides.each_ref().map(String::as_str)),
            "{template}"
        );
    }
    let sides = pair("function f(x){go();TAIL} f(1);");
    let [a, b] = sides.each_ref().map(String::as_str);
    for tail in [
        "return x.get;",
        "return x();",
        "return other;",
        "return +x;",
        "return (x,y);",
        "return\nx;",
        "throw x;",
        "return x + 0;",
    ] {
        assert!(!accepted([a, &b.replace("return x;", tail)]), "{tail}");
    }
    assert!(discarded_returns([a, &format!("{b} const ;")]).is_err());
    assert!(discarded_returns([a, &b.repeat(2048)]).is_err());
}

#[test]
fn bound_work_without_accepting_partial_evidence() {
    for n in [1, 64, 65] {
        let sides = pair(&format!(
            "function f(x){{ effect(x);TAIL }} {}",
            "f(0);".repeat(n)
        ));
        assert_eq!(accepted(sides.each_ref().map(String::as_str)), n <= 64);
    }
    for n in [16, 17] {
        let code = (0..n)
            .map(|i| format!("function f{i}(x){{ x.go();TAIL }} f{i}(0);"))
            .collect::<Vec<_>>()
            .join("\n");
        let sides = pair(&code);
        assert_eq!(accepted(sides.each_ref().map(String::as_str)), n <= 16);
    }
}

fn early(body: &str) -> [String; 2] {
    let input = pair(&format!(
        "function f(x,y){{ {body} done();TAIL }} export function run(o) {{ f(o, 2); }}"
    ));
    let [short, long] = input;
    [short, long.replace("return;", "return x;")]
}

#[test]
fn pair_early_exits_through_blocks_guards_and_counted_loops() {
    let sides = early("for(let i=0;i<y;i++){if(x.stop(i)) return; else if(x.abort) {return;} }");
    let [a, b] = sides.each_ref().map(String::as_str);
    for pair in [[a, b], [b, a]] {
        assert!(accepted(pair));
    }
    for edit in [
        b.replace("i<y", "i<=y"),
        b.replace("i++", "++i"),
        b.replace("stop(i)", "stop(i+1)"),
        b.replace("abort", "ready"),
        b.replace("done()", "other()"),
        b.replacen("return x;", "return y;", 1),
        b.replacen("return x;", "return x.value;", 1),
        b.replacen("return x;", "return (x);", 1),
        b.replacen("return x;", "return\nx;", 1),
        b.replacen("return x;", "throw x;", 1),
        b.replace("f(o, 2);", "return f(o, 2);"),
    ] {
        assert!(!accepted([a, &edit]), "{edit}");
    }
}

#[test]
fn reject_shadowed_nested_and_cleanup_sensitive_exits() {
    for body in [
        "if(y){ return; let x; }",
        "if(y){ const x=other(); return; }",
        "for(let x=0;x<y;x++){ if(x) return; }",
        "try { if(y) return; } finally { log(x); }",
        "for(const v of y){ if(v) return; }",
        "function leak(){return;} publish(leak());",
        "register(()=>{return;});",
        "if(y) { function g() {return;} publish(g()); }",
        "if(y) return; x=other;",
    ] {
        let sides = early(body);
        assert!(!accepted(sides.each_ref().map(String::as_str)), "{body}");
    }
    for client in [
        "export {f};",
        "publish(f);",
        "const result=f(a,b);",
        "eval('f(1)');",
    ] {
        let sides = early("if(y)return;").map(|s| s + client);
        assert!(!accepted(sides.each_ref().map(String::as_str)), "{client}");
    }
}

#[test]
fn early_exit_limits_reject_the_whole_module() {
    for n in [15, 16, 17] {
        let many = early(&"if(test()) return;".repeat(n));
        assert_eq!(accepted(many.each_ref().map(String::as_str)), n <= 16);
        let deep = early(&format!("{}return;", "if(test())".repeat(n)));
        assert_eq!(accepted(deep.each_ref().map(String::as_str)), n < 16);
    }
}
