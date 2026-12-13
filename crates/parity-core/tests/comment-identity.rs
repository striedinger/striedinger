use parity_core::comment_identity;

#[test]
fn standalone_comments_leave_exact_bytes_and_line_boundaries() {
    let a = "// é\nexport function f(x) {\n  /* 😀\n   block */\n  return\n  // line\n  x;\n}\n";
    let b = "export function f(x) {\n  return\n  x;\n}\n\t// tail\n";
    let found = comment_identity([a, b]).unwrap().unwrap();
    assert_eq!(
        found.canonical,
        "export function f(x) {\n  return\n  x;\n}\n"
    );
    assert_eq!(found.removed_lines[0].len(), 3);
    for (source, ranges) in [a, b].into_iter().zip(found.removed_lines) {
        let mut text = source.to_owned();
        for [start, end] in ranges.into_iter().rev() {
            text.replace_range(start as usize..end as usize, "");
        }
        assert_eq!(text, found.canonical);
    }
}

#[test]
fn automatic_semicolon_insertion_and_embedded_text_block_identity() {
    for [a, b] in [
        ["function f(x){return /*\n*/ x}", "function f(x){return x}"],
        [
            "function f(x){return /*\u{2028}*/ x}",
            "function f(x){return x}",
        ],
        ["function f(x){return\n// hi\nx}", "function f(x){return x}"],
        ["function f(){throw\n// throw\nx}", "function f(){throw x}"],
        [
            "function f(x){return /* text */ x}",
            "function f(x){return x}",
        ],
        ["// a\n'use strict';", "// b\n'use sloppy';"],
        ["// line\nexport const x='//';", "export const x='';"],
        ["tag`a\n// line\nb`", "tag`a\nb`"],
        ["// a\n/a/i.test(x)", "/a/iu.test(x)"],
        ["// line\nconst x=0;const x=1;", "const x=0;const x=1;"],
        ["// line\nf()", "g()"],
        ["#!tool\n// line\nf()", "#!tool\nf()"],
    ] {
        for pair in [[a, b], [b, a]] {
            assert!(!matches!(comment_identity(pair), Ok(Some(_))), "{pair:?}");
        }
    }
}
