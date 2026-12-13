use parity_core::{AsyncLibrary, ProjectFile, continuations};
use serde_json::{Value, json};

const HELPER: &str = "export async function settle(p, ok, fail) { let v; try { v = await p; } catch (e) { if (!fail) throw e; fail(e); return; } await ok(v); }";
const INLINE: &str = "async function run(){await Promise.all([other(), enabled ? SITE : Promise.resolve()]);await output.finalize();}";
const COLLECT: &str = "async function group(){const items=[]; for(const x of xs){ if(!x) continue; items.push(SITE); } await Promise.all(items);} async function caller(){await group(); return true;}";
fn inspect([left, right]: [&str; 2], body: &str) -> Value {
    let mut libraries = [(); 2].map(|()| {
        let path = "helper.js";
        AsyncLibrary::new(
            [(
                path.to_string(),
                ProjectFile {
                    path,
                    text: Some(HELPER),
                },
            )]
            .into(),
        )
    });
    let a = left.replace(
        "SITE",
        &format!("read().then(function done(x){{{body} return undefined;}})"),
    );
    let b = right.replace(
        "SITE",
        &format!("settle(read(),function done(x){{{body}}})"),
    );
    let candidate = format!("import {{settle}} from './helper.js';{b}");
    let sites = continuations("caller.js", [&a, &candidate], &mut libraries).unwrap();
    assert_eq!(sites.len(), 1);
    json!(sites[0].join)
}

#[test]
fn both_paths_require_a_normal_undefined_completion() {
    for (pattern, shape) in [(INLINE, "guarded_call"), (COLLECT, "collected_return")] {
        assert_eq!(inspect([pattern; 2], "if(x)send(x);")["shape"], shape);
        for body in [
            "return x;",
            "return read();",
            "if(x)return true;",
            "throw x;",
            "if(x)send(x);else return x;",
        ] {
            assert!(inspect([pattern; 2], body).is_null(), "{body}");
        }
    }
}

#[test]
fn guarded_path_requires_the_same_group_and_immediate_call() {
    for (before, after) in [
        ("run()", "run(Promise)"),
        ("enabled", "!enabled"),
        ("enabled", "await enabled"),
        ("resolve()", "resolve(1)"),
        ("other()", "other(), extra()"),
        ("other()", "...other()"),
        ("other()", "something()"),
        ("finalize()", "finalize(1)"),
        ("await output", "stop();await output"),
        ("finalize()", "cancel()"),
        ("SITE : Promise.resolve()", "Promise.resolve() : SITE"),
    ] {
        let changed = INLINE.replace(before, after);
        assert!(inspect([INLINE, &changed], "close();").is_null(), "{after}");
    }
}

#[test]
fn collection_requires_non_escaping_array_and_a_unique_bound_caller() {
    for (before, after) in [
        ("const items", "let items"),
        (
            "async function group(){const items",
            "const items=[];async function group(){const local",
        ),
        ("if(!x)", "touch(items);if(!x)"),
        ("items.push", "await tick(); items.push"),
        ("for(", "for await("),
        ("caller()", "caller(group)"),
        ("return true", "return false"),
        ("await group()", "await other(group)"),
        ("await group()", "group=other;await group()"),
        ("await group()", "await group();return true;await group()"),
        ("await group()", "await group();work()"),
    ] {
        let changed = COLLECT.replace(before, after);
        assert!(inspect([&changed; 2], "send(x);").is_null(), "{after}");
    }
}

#[test]
fn generator_suspension_can_move_registration_to_a_different_turn() {
    let generator = INLINE
        .replace("function run", "function* run")
        .replace("enabled", "(yield enabled)");
    assert!(inspect([&generator; 2], "close();").is_null());
}
