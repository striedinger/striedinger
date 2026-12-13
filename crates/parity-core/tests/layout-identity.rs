use parity_core::layout_identity;
use serde_json::json;

#[test]
fn reconstructs_canonical_bytes_from_either_side() {
    let a = "function f({β:[x, ]},[y=z\n\t.k]){return α.p(x,y)}";
    let b = "function f({β:[x ],},[y=z.k,]){return α\n .p(x,y)}";
    for pair in [[a, b], [b, a]] {
        let layout = layout_identity(pair).unwrap().unwrap();
        assert_eq!(
            layout.canonical,
            "function f({β:[x ]},[y=z.k]){return α.p(x,y)}"
        );
        for (source, edits) in pair.into_iter().zip(layout.edits) {
            let mut result = source.to_owned();
            for item in edits.into_iter().rev() {
                let item = json!(item);
                let [start, end]: [usize; 2] =
                    serde_json::from_value(item["span"].clone()).unwrap();
                match &source[start..end] {
                    "," if source[end..].starts_with('}') => {
                        assert_eq!(item["kind"], "object_comma");
                    }
                    "," => assert_eq!(item["kind"], "array_comma"),
                    "\n\t" | "\n " => assert_eq!(item["kind"], "member_break"),
                    other => panic!("bad edit: {other}"),
                }
                result.replace_range(start..end, "");
            }
            assert_eq!(result, layout.canonical);
        }
    }
}

#[test]
fn blocks_elisions_rest_assignments_and_unrelated_commas() {
    for (a, b) in [
        ("let [a]=x", "let [a,,]=x"),
        ("let [a,]=x", "let [a,,]=x"),
        ("let []=x", "let [,]=x"),
        ("let [,a]=x", "let [,a,]=x"),
        ("let [a,...b]=x", "let [a,...b,]=x"),
        ("let a;[a]=x", "let a;[a,]=x"),
        ("let a=[x]", "let a=[x,]"),
        ("let [a]=x;f(a)", "let [a,]=x;f(a,)"),
        ("let [a]=x;f('a')", "let [a,]=x;f('a,')"),
        ("let [a]=x;tag`a`", "let [a,]=x;tag`a,`"),
        ("let [a]=x;f(/a/)", "let [a,]=x;f(/a,/)"),
        ("let [a/*c*/]=x", "let [a,/*c*/]=x"),
        ("let [a]=x;let a", "let [a,]=x;let a"),
    ] {
        reject(a, b);
    }
}

#[test]
fn excludes_asi_hazards_and_other_member_syntax() {
    for (a, b) in [
        ("function f(){return a.b}", "function f(){return\na.b}"),
        ("a.b", "a\n.c"),
        ("a?.b", "a\n?.b"),
        ("a.b", "a\n?.b"),
        ("a .b", "a\n.b"),
        ("a[b]", "a\n[b]"),
        ("a.b.c", "a.b\n.c"),
        ("a().b", "a()\n.b"),
        ("a/*x*/.b", "a/*x*/\n.b"),
        ("1..toString()", "1.\n.toString()"),
        ("a.b;tag`a.b`", "a\n.b;tag`a\n.b`"),
        ("a.b;let x='a b'", "a\n.b;let x='ab'"),
        ("a.b;//a", "a\n.b;// a"),
        ("a.b;c()", "a\n.b; c()"),
        ("a.b", "a.b"),
    ] {
        reject(a, b);
    }
}

fn reject(a: &str, b: &str) {
    for pair in [[a, b], [b, a]] {
        assert!(!matches!(layout_identity(pair), Ok(Some(_))), "{pair:?}");
    }
}

#[test]
fn verify_only_inter_property_comment_gaps() {
    let a = "const o = { β: 1, \n  // 😀\n  [next()]: { a, \n// ok\n b }, ...more };";
    let b = "const o = { β: 1, [next()]: { a, b }, ...more };";
    for pair in [[a, b], [b, a]] {
        let found = layout_identity(pair).unwrap().unwrap();
        assert_eq!(found.model, "esm-property-comment-v1");
        assert_eq!(found.canonical, b);
        for (src, edits) in pair.into_iter().zip(found.edits) {
            let mut raw = src.to_owned();
            for edit in edits.into_iter().rev() {
                let edit = json!(edit);
                let [start, end]: [usize; 2] =
                    serde_json::from_value(edit["span"].clone()).unwrap();
                assert_eq!(edit["kind"], "property_comment");
                assert!(matches!(&src[start..end], "\n  // 😀\n  " | "\n// ok\n "));
                raw.replace_range(start..end, "");
            }
            assert_eq!(raw, b);
        }
    }
    for altered in [
        b.replace("next()", "next"),
        b.replace("a, b", "b, a"),
        b.replace("1,", "2,"),
        b.replace("...more", "more"),
    ] {
        reject(a, &altered);
    }
    for (a, b) in [
        ("f(x, \n// s\n y)", "f(x, y)"),
        ("let v=[x, \n// s\n y]", "let v=[x, y]"),
        ("let {x, \n// s\n y}=z", "let {x, y}=z"),
        ("let v={x, \n// s\u{2028} z,\n y}", "let v={x, y}"),
        ("let v={x, \n// s\n // t\n y}", "let v={x, y}"),
        ("let v={x, \n/* s */\n y}", "let v={x, y}"),
        (
            "function f(){return\n// x\n{a, \n// y\n b}}",
            "function f(){return {a, b}}",
        ),
        ("let v={x, \n// s\n y: 'a'}", "let v={x, y: 'b'}"),
    ] {
        reject(a, b);
    }
}
