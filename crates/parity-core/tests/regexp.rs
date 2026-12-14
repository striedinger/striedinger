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

#[test]
fn string_intrinsics_cover_global_repetition_and_composed_binding_commas() {
    use parity_core::string_intrinsic_equivalence;
    let a = r"function f({x}){return [x.match(/(a)+/g),x.split(/(\s+)/u),x.replace(/a/,f),x.replaceAll(/\d+/g,f),/a/.test(x)]}";
    let b = r"function f({x,}){return [x.match(/(a)+/gu),x.split(/(\s+)/),x.replace(/a/u,f),x.replaceAll(/\d+/gu,f),/a/u.test(x)]}";
    for pair in [[a, b], [b, a]] {
        assert!(regexp_intrinsic_equivalence(pair).unwrap().is_none());
        let proof = string_intrinsic_equivalence(pair).unwrap().unwrap();
        assert_eq!(proof.canonical, a.replace("/u)", "/)"));
        let commas = proof.binding_commas.unwrap();
        let sites = json!(proof.sites);
        assert_eq!(proof.sites.len(), 5);
        for (side, source) in pair.into_iter().enumerate() {
            let mut text = source.to_owned();
            for &i in commas[side].iter().rev() {
                assert_eq!(text.remove(i as usize), ',');
            }
            for site in sites.as_array().unwrap().iter().rev() {
                if site["unicode_side"] == side {
                    let end = usize::try_from(site["literals"][side][1].as_u64().unwrap()).unwrap();
                    assert_eq!(text.remove(end - 1), 'u');
                }
            }
            assert_eq!(text, proof.canonical);
        }
    }
}

#[test]
fn string_policy_refuses_escaping_patterns_dispatch_ambiguity_and_unrelated_edits() {
    use parity_core::string_intrinsic_equivalence;
    for expr in [
        "x.split(/./)",
        "x.replaceAll(/a*/g,f)",
        "x.match(/[^x]/)",
        "x.match(/s/i)",
        "x.match(/x/y)",
        "x.matchAll(/x/g)",
        "x.match(/x/d)",
        "x.split(/x/,n)",
        "x.replaceAll(/x/,f)",
        "x.replace(/x/,...f)",
        "x.split(.../x/)",
        "x.split?.(/x/)",
        "x?.split(/x/)",
        "x['split'](/x/)",
        "x.match(f(/x/))",
        "const re=/x/;x.match(re);read(re)",
        "({match(r){return r.unicode}}).match(/x/)",
        "class C extends B { f(){return super.match(/x/)} }",
        "x.replace(/x/,/x/)",
        "x.split(/x/);y.match(/s/i)",
        "x.match(/x/);leak(/x/)",
    ] {
        let changed = expr
            .replace("/g", "/gu")
            .replace("/i", "/iu")
            .replace("/y", "/yu")
            .replace("/d", "/du")
            .replace("/)", "/u)")
            .replace("/,", "/u,")
            .replace("/;", "/u;");
        assert_ne!(expr, changed);
        assert!(
            !matches!(string_intrinsic_equivalence([expr, &changed]), Ok(Some(_))),
            "{expr}"
        );
    }
    for candidate in [
        "x.split(/x/u);f(a,)",
        "x.split(/x/u);f(au)",
        "x.split(/x/u);f(u,a)",
    ] {
        assert!(
            string_intrinsic_equivalence(["x.split(/x/);f(a)", candidate])
                .unwrap()
                .is_none()
        );
    }
}

#[test]
fn module_patterns_require_a_closed_set_of_ordinary_uses() {
    use parity_core::string_intrinsic_equivalence as compare;
    assert!(
        compare(["const re=/x/;x.match(re)", "const re=/x/u;x.match(re)"])
            .unwrap()
            .is_some()
    );
    let plain = r#"const rx = /[ab]+/; export function f(v){return rx.test(v) && rx.test("a")}"#;
    let changed = plain.replace("/;", "/u;");
    let proof = compare([plain, &changed]).unwrap().unwrap();
    assert_eq!(proof.canonical, plain);
    let sites = json!(proof.sites);
    for side in 0..2 {
        assert_eq!(sites[0]["binding"][side]["declaration"], json!([6, 8]));
        assert_eq!(
            sites[0]["binding"][side]["references"]
                .as_array()
                .unwrap()
                .len(),
            2
        );
    }
    for suffix in [
        "export {rx}",
        "export {rx as x}",
        "export default rx",
        "export {rx as default}",
        "console.log(rx)",
        "const a=rx",
        "const a={rx}",
        "const a=()=>rx",
        "rx.lastIndex=1",
        "rx.flags",
        "rx.unicode",
        "rx.exec(x)",
        "rx.test.call(rx, x)",
        "const {test}=rx",
        "rx.test = other",
        "const a=rx.test",
        "eval('rx')",
        "(eval)('rx')",
        r"\u0065val('rx')",
        "function leak(x=rx){return x}",
        "function leak(){return eval('rx')}",
        "new rx.test(x)",
        "rx?.test(x)",
        "rx.test?.(x)",
        "rx.test(...x)",
        "class C{#p=rx}",
        "export const copy=rx",
        "rx.test(rx)",
        "x[rx]",
        "delete rx.test",
        "rx.test(x,rx)",
        "const a={ [rx]: 1 }",
        "const x=import(rx)",
        r"export {\u0072x as hidden}",
    ] {
        let a = format!("{plain}\n{suffix}");
        let b = format!("{changed}\n{suffix}");
        assert!(compare([&a, &b]).unwrap().is_none(), "{suffix}");
    }
    for a in [
        "export const r=/x/; r.test(x)",
        "let r=/x/; r.test(x)",
        "const r=/x/;function f(r){return r.test(x)}",
        "function f(){const r=/x/;return r.test(x)}",
        "const r=/x/g; r.test(x)",
        "const r=/x/g; r.exec(x)",
    ] {
        let b = a.replace("/;", "/u;").replace("/g;", "/gu;");
        assert!(compare([a, &b]).unwrap().is_none(), "{a}");
    }
    let x = "const r=/x/;".to_owned() + &"r.test(x);".repeat(129);
    assert!(compare([&x, &x.replace("/;", "/u;")]).unwrap().is_none());
}

#[test]
fn allow_only_required_top_level_anchors_for_nullable_direct_scans() {
    use parity_core::string_intrinsic_equivalence as compare;
    for a in [
        r"/^[ \t]*/.exec(x)",
        r"/a*$/.test(x)",
        r"const r=/^a*|b*$/; r.test(x)",
    ] {
        let b = a.replace("/.", "/u.").replace("/;", "/u;");
        assert!(compare([a, &b]).unwrap().is_some(), "{a}");
        assert!(regexp_intrinsic_equivalence([a, &b]).unwrap().is_none());
    }
    for a in [
        "x.split(/^a*/)",
        "x.match(/^a*/g)",
        "/a*|b*$/.exec(x)",
        "/(?:^a)?/.test(x)",
        "/^.*$/.test(x)",
    ] {
        let b = a
            .replace("/.", "/u.")
            .replace("/)", "/u)")
            .replace("/g)", "/gu)");
        assert!(compare([a, &b]).unwrap().is_none(), "{a}");
    }
}

#[test]
fn case_folding_requires_an_explicit_version_and_checks_every_atom() {
    use parity_core::{string_intrinsic_equivalence, unicode17_intrinsic_equivalence as compare};
    for a in [
        r"/^#[\da-f]{6}$/i.exec(x)",
        r"const r=/\.jpe?g$/i; r.test(x)",
        r"x.replaceAll(/[a-j]+/gi,fn)",
        r"/^<\/head\s{0,64}>/i.exec(x)",
        r"/^(?:na|n\/a|null|none|nan|-|—|\?)$/i.test(x)",
        r"/[×÷\s\u2000-\u206f]+/i.test(x)",
        r"/[\xa0-\xb4\xb6-\xbf]/i.test(x)",
    ] {
        let b = a
            .replace("i.", "iu.")
            .replace("i;", "iu;")
            .replace("i,", "iu,");
        assert!(string_intrinsic_equivalence([a, &b]).unwrap().is_none());
        let proof = compare([&b, a]).unwrap().unwrap();
        assert_eq!(json!(proof.sites)[0]["case_folding"], "17.0.0");
    }
    for pattern in [
        "k",
        "K",
        "s",
        "S",
        "ſ",
        "\u{212a}",
        "ß",
        "[a-z]",
        "[A-Z]",
        "[r-t]",
        "[J-L]",
        "[a-k]",
        "a(?:S)?",
        "x|[k]",
        r"\x6b",
        r"\u0053",
        r"[\x61-\x7A]",
        r"\w",
        r"[\w]",
        r"\S",
        r"[\S]",
        r"[\xb4-\xb6]",
        r"\xb5",
        r"[\u2000-\u2070]",
        r"[\u1fff-\u206f]",
        r"[×-÷]",
        "—|a[K]",
        r".",
        "[一]",
    ] {
        let a = format!("/{pattern}/i.test(x)");
        let b = a.replace("/i.", "/iu.");
        assert!(compare([&a, &b]).unwrap().is_none(), "{pattern}");
    }
}

#[test]
fn explicit_ascii_repair_requires_the_exact_direct_global_pair() {
    use parity_core::{
        regexp_intrinsic_equivalence, string_intrinsic_equivalence as compare,
        unicode17_intrinsic_equivalence,
    };
    let original = "function f(x){return x.replaceAll(/[a-z]/gi,fn)}";
    let fixed = original.replace("/[a-z]/gi", "/[A-Za-z]/gu");
    for (i, pair) in [[&fixed[..], original], [original, &fixed[..]]]
        .into_iter()
        .enumerate()
    {
        assert!(regexp_intrinsic_equivalence(pair).unwrap().is_none());
        let proof = compare(pair).unwrap().unwrap();
        assert_eq!(proof.canonical, original);
        let site = &json!(proof.sites)[0];
        assert_eq!(site["unicode_side"], i);
        assert_eq!(site["ascii_letters"]["model"], "ascii-letters-v1");
        assert_eq!(
            site["ascii_letters"]["sha256"],
            parity_core::sha256(include_bytes!("../proofs/AsciiLetters.lean"))
        );
        assert!(site.get("case_folding").is_none());
    }
    for incorrect in [
        "/[a-z]/giu",
        "/[A-Za-z]/giu",
        "/[A-z]/gu",
        "/[A-Za-z]/u",
        "/[A-Ya-z]/gu",
        "/[A-Za-z]+/gu",
        "/([A-Za-z])/gu",
    ] {
        let candidate = original.replace("/[a-z]/gi", incorrect);
        assert!(
            unicode17_intrinsic_equivalence([original, &candidate])
                .unwrap()
                .is_none(),
            "{incorrect}"
        );
    }
    for other in [
        fixed.replace(",fn", ",changed"),
        fixed.replace("return", "side();return"),
        fixed.replace("x.replace", "y.replace"),
    ] {
        assert!(compare([original, &other]).unwrap().is_none());
    }
    for src in [
        "const p=/[a-z]/gi; x.replaceAll(p,fn)",
        "x.replace(/[a-z]/gi,fn)",
        "x.split(/[a-z]/gi)",
        "x.replaceAll(...[/[a-z]/gi,fn])",
        "x.replaceAll(/[a-z]/gi,...fn)",
    ] {
        assert!(
            compare([src, &src.replace("/[a-z]/gi", "/[A-Za-z]/gu")])
                .unwrap()
                .is_none()
        );
    }
}
