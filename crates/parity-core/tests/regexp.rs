use parity_core::regexp_intrinsic_equivalence;
use serde_json::json;

#[test]
fn checks_each_direction_including_nested_calls_with_byte_offsets() {
    let before = r"const emoji='😀'; /^(a|b)+$/u.test(/(\d+)\s/.exec(text));";
    let after = r"const emoji='😀'; /^(a|b)+$/.test(/(\d+)\s/u.exec(text));";
    let expected = r"const emoji='😀'; /^(a|b)+$/.test(/(\d+)\s/.exec(text));";
    let proof = regexp_intrinsic_equivalence([before, after])
        .unwrap()
        .unwrap();
    assert_eq!(proof.canonical, expected);
    let sites = json!(proof.sites);
    assert_eq!(sites[0]["method"], "test");
    assert_eq!(sites[1]["method"], "exec");
    for (side, source) in [before, after].into_iter().enumerate() {
        assert_eq!(sites[side]["unicode_side"], side);
        let end = usize::try_from(sites[side]["literals"][side][1].as_u64().unwrap()).unwrap();
        let mut text = source.to_owned();
        assert_eq!(text.remove(end - 1), 'u');
        assert_eq!(text, expected);
    }
}

#[test]
fn refuses_unsafe_atoms_even_inside_optional_or_unreachable_terms() {
    for pattern in [
        ".",
        "a|",
        "(a)?",
        "a*",
        "(?:^|b)",
        "^$",
        "a.*",
        "x|.",
        "a(?:b|.)?",
        "a[^c]",
        "a(?=b)",
        "(?<=a)b",
        "(?i:a)",
        "a(?<named>b)",
        r"\D",
        r"a[\W]",
        r"\S",
        r"\btest",
        r"(a)\1",
        r"\p{Letter}",
        r"\u{61}",
        r"\uD800",
        r"[\uDBFF]",
        r"[\u0000-\uFFFF]",
        r"[a-\uDFFF]",
        r"\uD83D\uDE00",
        "😀",
        "[😀]",
        "a.{0}",
    ] {
        for method in ["test", "exec"] {
            let a = format!("/{pattern}/.{method}(text)");
            let b = format!("/{pattern}/u.{method}(text)");
            assert!(
                !matches!(regexp_intrinsic_equivalence([&a, &b]), Ok(Some(_))),
                "{pattern}"
            );
        }
    }
}

#[test]
fn only_a_fresh_literal_used_by_an_ordinary_intrinsic_call_can_qualify() {
    for [a, b] in [
        ["/s/i.test(x)", "/s/iu.test(x)"],
        ["/s/g.test(x)", "/s/gu.test(x)"],
        ["/s/y.test(x)", "/s/uy.test(x)"],
        ["/s/.test(x)", "/s/u.test(y)"],
        ["/s/.test(x)", "/s/u.exec(x)"],
        ["/s/.test(x)", "/k/u.test(x)"],
        ["/s/.test(x); read()", "/s/u.test(x); uread()"],
        ["/s/.test(x); /./.exec(y)", "/s/u.test(x); /./u.exec(y)"],
        ["const r=/s/;r.test(x)", "const r=/s/u;r.test(x)"],
        ["x.match(/s/)", "x.match(/s/u)"],
        ["f(/s/)", "f(/s/u)"],
        ["new /s/.test(x)", "new /s/u.test(x)"],
        ["/s/.test.call(r,x)", "/s/u.test.call(r,x)"],
        ["/s/.test?.(x)", "/s/u.test?.(x)"],
        ["/s/?.test(x)", "/s/u?.test(x)"],
        ["/s/['test'](x)", "/s/u['test'](x)"],
        ["/s/.test(...x)", "/s/u.test(...x)"],
        ["'/s/.test(x)'", "'/s/u.test(x)'"],
    ] {
        for pair in [[a, b], [b, a]] {
            assert!(
                !matches!(regexp_intrinsic_equivalence(pair), Ok(Some(_))),
                "{pair:?}"
            );
        }
    }
}

#[test]
fn a_bounded_number_of_required_non_surrogate_patterns_can_match() {
    let plain = r"/^[\w.\s$-]+(?:\d{1,3})?$/.test(x);/[一-龥é]+/.exec(y);";
    let unicode = plain.replace("/.", "/u.");
    assert!(
        regexp_intrinsic_equivalence([plain, &unicode])
            .unwrap()
            .is_some()
    );
    let a = "/a/.test(x);".repeat(129);
    let b = a.replace("/.", "/u.");
    assert!(!matches!(
        regexp_intrinsic_equivalence([&a, &b]),
        Ok(Some(_))
    ));
}
