use parity_core::binding_identity;

#[test]
fn both_sides_normalize_only_trailing_object_binding_commas() {
    let a = "export function f({β: {x = g(), }, [k()]: y }){return {x, y, }}";
    let b = "export function f({β: {x = g() }, [k()]: y, }){return {x, y, }}";
    let found = binding_identity([a, b]).unwrap().unwrap();
    assert_eq!(
        found.canonical,
        "export function f({β: {x = g() }, [k()]: y }){return {x, y, }}"
    );
    for (src, positions) in [a, b].into_iter().zip(found.comma_bytes) {
        let [offset]: [u32; 1] = positions.try_into().unwrap();
        assert_eq!(src.as_bytes()[offset as usize], b',');
    }
    let reversed = binding_identity([b, a]).unwrap().unwrap();
    assert_eq!(found.canonical, reversed.canonical);
}

#[test]
fn comma_changes_in_other_contexts_never_qualify() {
    for (a, b) in [
        ("const [a,] = x", "const [a,,] = x"),
        ("let a = [x,]", "let a = [x,,]"),
        ("let a = {x}", "let a = {x,}"),
        ("let a; ({a} = x)", "let a; ({a,} = x)"),
        ("function f(x){}", "function f(x,){}"),
        ("const {a} = obj; f(a)", "const {a,} = obj; f(a,)"),
        ("const {a} = obj; f('a')", "const {a,} = obj; f('a,')"),
        ("const {a} = obj; /a/", "const {a,} = obj; /a,/"),
        ("const {a} = obj; tag`x`", "const {a,} = obj; tag`x,`"),
        ("const {x /*,*/} = obj", "const {x, /**/} = obj"),
        ("const {a = f()} = obj", "const {a = g(),} = obj"),
        ("const {a, b} = obj", "const {b, a,} = obj"),
        ("const {a, ...rest} = obj", "const {a, ...rest,} = obj"),
        ("let {a} = obj", "let {a,,} = obj"),
    ] {
        for pair in [[a, b], [b, a]] {
            assert!(!matches!(binding_identity(pair), Ok(Some(_))), "{pair:?}");
        }
    }
}
