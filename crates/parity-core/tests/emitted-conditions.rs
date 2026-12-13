use parity_core::lower_changes;

fn view(test: &str) -> String {
    format!(
        "import {{jsx as h,jsxs as many}} from 'react/jsx-runtime';export function List({{queue}}){{return many('section',{{children:[h('p',{{}}),{test}?h('i',{{children:'empty'}}):h('ul',{{}})]}})}}"
    )
}

fn rejects(a: &str, b: &str) {
    if let Ok(edits) = lower_changes("list.js", [a, b]) {
        assert!(edits.iter().any(|e| e.comparison.is_err()), "{b}");
    }
}

#[test]
fn extracts_independent_resolved_child_conditions() {
    let build = |a: &str, b: &str| {
        view(a).replace("h('p',{})", &format!("h('p',{{children:{b}?'yes':'no'}})"))
    };
    let a = build("queue.length === 0", "queue.size > 8");
    let b = build("0 === queue.length", "8 < queue.size");
    let changes = lower_changes("list.js", [&a, &b]).unwrap();
    assert_eq!(changes.len(), 2);
    for (edit, (kind, key)) in changes.iter().zip([
        ("jsx_order_condition", "size"),
        ("jsx_effect_condition", "length"),
    ]) {
        assert_eq!(edit.kind, kind);
        assert!(edit.comparison.is_ok());
        let op = edit.preserved_operation.as_ref().unwrap();
        let receiver = op.receiver.as_ref().unwrap();
        assert_eq!(receiver.binding, "queue");
        assert_eq!(receiver.path, [key]);
        assert!(!receiver.invoke);
        for (text, [start, end]) in [&a, &b].into_iter().zip(op.operand_ranges) {
            assert_eq!(
                text.get(start as usize..end as usize).unwrap(),
                format!("queue.{key}")
            );
        }
    }
}

#[test]
fn rejects_writes_calls_coercion_repeated_reads_and_changed_context() {
    let a = view("queue.length === 0");
    let b = view("0 === queue.length");
    for expr in [
        "queue.length == 0",
        "queue.size === 0",
        "queue.length++ === 0",
        "queue.length === 0 && queue.length === 0",
        "queue?.length === 0",
        "queue['length'] === 0",
        "queue.length() === 0",
        "queue.length === other.value",
        "confirm()",
        "queue.length > 0",
        "0 /* edit */ === queue.length",
    ] {
        rejects(&a, &view(expr));
    }
    for changed in [
        b.replace("'empty'", "'full'"),
        b.replace("'p'", "'span'"),
        b.replace("section", "main"),
        b.replace("return ", "log();return "),
        b.replace("h('ul',{})", "h('ul',{onClick:close})"),
    ] {
        rejects(&a, &changed);
    }
}

#[test]
fn requires_resolved_runtime_and_visible_receiver() {
    for (from, to) in [
        ("react/jsx-runtime", "other/react/jsx-runtime"),
        ("jsxs as many", "custom as many"),
        ("{queue}", "{queue,many}"),
        ("{queue}", "{other}"),
        ("return many", "eval('');return many"),
        ("return many", "many=other;return many"),
        ("return many", "return many?."),
        ("children:[", "children:null,children:["),
        ("children:[", "...props,children:["),
        ("children:[", "onClick:["),
        ("export function", "export async function"),
    ] {
        let source = |test| view(test).replace(from, to);
        rejects(&source("queue.length === 0"), &source("0 === queue.length"));
    }
}

#[test]
fn unrelated_unsupported_edits_keep_other_function_obligations() {
    let a = view("queue.length === 0") + "export function next(x){return x === 1}";
    let b = a
        .replace("'empty'", "'ready'")
        .replace("x === 1", "x === 2");
    let changes = lower_changes("list.js", [&a, &b]).unwrap();
    assert_eq!(changes.len(), 2);
    assert!(changes[0].comparison.is_err());
    assert_eq!(changes[1].name, "next");
    assert!(changes[1].comparison.is_ok());
}
