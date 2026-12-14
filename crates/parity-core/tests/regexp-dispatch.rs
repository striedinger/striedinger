use parity_core::regexp_dispatch;

fn pair(text: &str) -> Option<parity_core::DispatchWitness> {
    regexp_dispatch([text, &text.replace("/a/g", "/a/gu")])
}

#[test]
fn follows_the_first_receiver_call_through_binding_and_argument_evaluation() {
    for expr in [
        "return x.run(/a/g)",
        "const v = x.step().run(/a/g, 1); return v",
        "return x.run(/a/g).other(effect())",
        "const [v] = x.run(/a/g); return v",
        "for (const v of x.run(/a/g)) return v",
        "const re = /a/g; return x.run(re)?.value ?? 1",
        "return forward(x)",
    ] {
        let source = format!(
            "const list={{2:[,true]}}; function forward(y){{return y.run(/a/g)}} export function check(x){{{expr}}}"
        );
        let witness = pair(&source).expect(expr);
        assert_eq!(witness.export, "check");
        assert_eq!(witness.methods.last().unwrap(), "run");
        assert!(!witness.sites[0].unicode);
        assert!(witness.sites[1].unicode);
    }
}

#[test]
fn skips_unresolved_initialization_calls_and_catch_paths() {
    for statement in [
        "return x && x.run(/a/g)",
        "return x.run(/a/g, sideEffect())",
        "return x.run(/a/g, ...args)",
        "throw 1; x.run(/a/g)",
        "try { return x.run(/a/g) } catch {}",
        "return x[f()](/a/g)",
        "return x.run(/a/g, {get name(){return 1}})",
        "return x.run(/a/g, {[f()]: 1})",
        "return x.run(/a/g, {...arg})",
        "return x.run(/a/g, new Set())",
        "return f(x)",
        "return y.run(/a/g)",
        "return x.run(/a/g); x = 0",
    ] {
        assert!(
            pair(&format!("export function f(x){{{statement}}}")).is_none(),
            "{statement}"
        );
    }
    for top in [
        "import 'dep';",
        "const x = Math.random();",
        "let {x}=foo;",
        "await 0;",
        "const c = [Date.now()];",
        "const o = { [g()]: 1 };",
    ] {
        assert!(
            pair(&format!("{top} export function f(x){{return x.run(/a/g)}}")).is_none(),
            "{top}"
        );
    }
}

#[test]
fn names_calls_and_observations_must_pair() {
    let base = "export function f(x){return x.run(/a/g)}";
    for candidate in [
        "export function f(x){return x.run(/a/gi)}",
        "export function f(x){return x.other(/a/gu)}",
        "export function f(x){return x.step().run(/a/gu)}",
        "export function f(x=0){return x.run(/a/gu)}",
        "export async function f(x){return x.run(/a/gu)}",
        "export function* f(x){return x.run(/a/gu)}",
        "export function other(x){return x.run(/a/gu)}",
        "export function f(x){return x.run(/a/guu)}",
    ] {
        assert!(regexp_dispatch([base, candidate]).is_none(), "{candidate}");
    }
}
