use parity_core::call_group_identity;

#[test]
fn grouped_calls_match_only_the_same_complete_value_position() {
    let first = "const s='😀';new C(f((g())),{icon:(h())},flag?i():(j()));";
    let second = "const s='😀';new C((f(g())),{icon:h()},flag?(i()):j());";
    let expected = "const s='😀';new C(f(g()),{icon:h()},flag?i():j());";
    for pair in [[first, second], [second, first]] {
        let found = call_group_identity(pair).unwrap().unwrap();
        assert_eq!(found.canonical, expected);
        for (source, groups) in pair.into_iter().zip(found.group_bytes) {
            let mut offsets = groups.concat();
            offsets.sort_unstable();
            let mut bytes = source.as_bytes().to_vec();
            for at in offsets.into_iter().rev() {
                assert!(matches!(bytes.remove(at as usize), b'(' | b')'));
            }
            assert_eq!(bytes, expected.as_bytes());
        }
    }
    let nested = call_group_identity(["x((f((g()))))", "x(f(g()))"])
        .unwrap()
        .unwrap();
    assert_eq!(nested.group_bytes[0], [[2, 11], [5, 9]]);
}

#[test]
fn grouping_changes_in_other_grammar_positions_are_never_erased() {
    for [a, b] in [
        ["f((obj?.g()).x)", "f(obj?.g().x)"],
        ["f((g?.()))", "f(g?.())"],
        ["f((obj.g()))", "f(obj.g())"],
        ["f((eval('x')))", "f(eval('x'))"],
        ["f((g(),h()))", "f(g(),h())"],
        ["f((g()) + h())", "f(g() + h())"],
        ["f((g())())", "f(g()())"],
        ["f(...(g()))", "f(...g())"],
        ["new (g())", "new g()"],
        ["const y = (g())", "const y = g()"],
        ["(g())\n(h())", "g()\nh()"],
        ["f((g('x')))", "f(g('(x)'))"],
        ["f((g(1)))", "f(g(2))"],
        ["f((g(/*x*/)))", "f(g())"],
        ["f((g()),'a()')", "f(g(),'a')"],
        ["f((g()),/a()/)", "f(g(),/a/)"],
        ["f((g()),h)", "f(g(),(h))"],
        ["f((g( )))", "f(g())"],
        ["f((g()))", "f(g()"],
        ["const x=1;const x=2;f((g()))", "const x=1;const x=2;f(g())"],
    ] {
        for pair in [[a, b], [b, a]] {
            assert!(
                !matches!(call_group_identity(pair), Ok(Some(_))),
                "{pair:?}"
            );
        }
    }
}
