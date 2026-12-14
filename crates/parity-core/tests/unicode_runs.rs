use parity_core::{
    regexp_intrinsic_equivalence, string_intrinsic_equivalence, unicode17_intrinsic_equivalence,
};
use serde_json::json;

#[test]
fn maximal_runs_are_recognized_in_both_directions() {
    for pattern in [
        r"[^a-z0-9]+",
        r"[^A-Z\d_]+",
        r"[^\w\s]+",
        r"[^一-龥é]+",
        r"[^\u0000-\uD7FF\uE000-\uFFFF]+",
        r"\S+",
        r"\W+",
        r"\D+",
        ".+",
    ] {
        let plain = format!("const x='😀'; /{pattern}/.test(x); /{pattern}/.exec(x)");
        let unicode = plain.replace("+/.", "+/u.");
        for (i, pair) in [[unicode.as_str(), plain.as_str()], [&plain, &unicode]]
            .into_iter()
            .enumerate()
        {
            let result = regexp_intrinsic_equivalence(pair).unwrap().unwrap();
            assert_eq!(result.canonical, plain);
            assert_eq!(result.sites.len(), 2);
            for site in result.sites {
                let site = json!(site);
                assert_eq!(site["unicode_side"], i);
                assert_eq!(site["run_model"], "unicode-runs-v1");
                assert!(site.get("case_folding").is_none());
            }
        }
    }
}

#[test]
fn maximal_runs_do_not_leak_into_arbitrary_terms_or_folding() {
    for pattern in [
        r"[^x]",
        r"[^x]+?",
        r"[^x]*",
        r"[^x]{2,}",
        r"[^x]{1,3}",
        r"[^x]{1,}",
        r"[^\D]+",
        r"[^\W]+",
        r"[^\S]+",
        r"[^\uD800]+",
        r"[^\uDFFF]+",
        r"[^\u0000-\uFFFF]+",
        r"[^\uD7FF-\uE000]+",
        r"[^😀]+",
        r"[^\u{1F600}]+",
        r"[^\p{Letter}]+",
        r"\P{ASCII}+",
        r"[^a]+|b",
        r"[^a]+b",
        r"a[^a]+",
        r"(?:[^a]+)",
        r"([^a])+",
        r"^.+$",
        r".+?",
        r".{1,2}",
        r"\W+\w",
        r"\D+|",
        r"(?=.)\D+",
        r"\S+?",
    ] {
        let a = format!("x.replaceAll(/{pattern}/g, f)");
        let b = format!("x.replaceAll(/{pattern}/gu, f)");
        for pair in [[a.as_str(), b.as_str()], [&b, &a]] {
            assert!(
                !matches!(unicode17_intrinsic_equivalence(pair), Ok(Some(_))),
                "{pattern}"
            );
        }
    }
    for flag in ["i", "gi", "s", "m", "d", "y", "gy"] {
        let plain = format!("x.match(/[^a]+/{flag})");
        let unicode = format!("x.match(/[^a]+/{flag}u)");
        assert!(!matches!(
            unicode17_intrinsic_equivalence([&plain, &unicode]),
            Ok(Some(_))
        ));
    }
}

#[test]
fn stored_runs_require_non_escaping_bindings_and_account_for_every_edit() {
    let before = r"const re=/[^a]+/g;function f({x}){return [x.match(re),x.match(re),x.split(/\D+/),x.replace(/.+/g,f),x.replaceAll(/\S+/g,f),x.match(/a/g)]}";
    let after = before
        .replace("{x}", "{x,}")
        .replace("/g", "/gu")
        .replace("/)", "/u)");
    assert!(
        regexp_intrinsic_equivalence([before, &after])
            .unwrap()
            .is_none()
    );
    let proof = string_intrinsic_equivalence([before, &after])
        .unwrap()
        .unwrap();
    assert_eq!(proof.canonical, before);
    assert!(proof.binding_commas.is_some());
    let sites = json!(proof.sites);
    assert_eq!(
        sites[0]["binding"][1]["references"]
            .as_array()
            .unwrap()
            .len(),
        2
    );
    assert_eq!(
        sites
            .as_array()
            .unwrap()
            .iter()
            .filter(|s| s["run_model"] == "unicode-runs-v1")
            .count(),
        4
    );
    assert!(sites[4].get("run_model").is_none());
    for suffix in [
        "export {re}",
        "read(re)",
        "x.matchAll(re)",
        "re.exec(x)",
        "eval('re')",
        "let leak=re.flags",
    ] {
        let a = format!("{before};{suffix}");
        let b = format!("{after};{suffix}");
        assert!(
            !matches!(string_intrinsic_equivalence([&a, &b]), Ok(Some(_))),
            "{suffix}"
        );
    }
    assert!(
        string_intrinsic_equivalence([before, &after.replace("[^a]", "[^b]")])
            .unwrap()
            .is_none()
    );
}

#[test]
fn end_anchored_dots_preserve_fixed_delimiters_and_optional_capture() {
    for (pattern, start, prefix, suffix, captured) in [
        (r"^\[(.*)\]$", true, 1, 1, true),
        (r"%.*$", false, 1, 0, false),
        (r"\x23key=(.*)!!$", false, 5, 2, true),
        (r"^aa.*aa$", true, 2, 2, false),
    ] {
        let a = format!(
            r#"x.replace(/{pattern}/,"$1");x.match(/{pattern}/);/{pattern}/.test(x);/{pattern}/.exec(x)"#
        );
        let b = a.replace("$/", "$/u");
        for pair in [[a.as_str(), b.as_str()], [&b, &a]] {
            let proof = string_intrinsic_equivalence(pair).unwrap().unwrap();
            assert_eq!(proof.canonical, a);
            assert_eq!(proof.sites.len(), 4);
            for site in proof.sites {
                let site = json!(site);
                assert_eq!(site["run_model"], "unicode-runs-v1");
                assert_eq!(
                    site["dot_tail"],
                    json!({
                        "from_start":start, "prefix_units":prefix, "suffix_units":suffix, "captured":captured
                    })
                );
            }
        }
    }
}

#[test]
fn reject_ambiguous_dot_boundaries_and_nonstandard_calls() {
    for pattern in [
        r"^.*$",
        r".*$",
        r"a.*",
        r"a.*?$",
        r"a.+$",
        r"a.{0,1}$",
        r"a(.)*$",
        r"a(.*|b)$",
        r"a(.*)(.)$",
        r"a.*.$",
        r"a(.*)\1$",
        r"a(.*)\n$",
        r"^😀.*$",
        r"a.*\uDE00$",
        r"a.*\d$",
        r"a.*[x]$",
        r"a(.*)z$|x",
        r"a(.*)(?=b)$",
        r"(?i:a).*$",
        r"a(?<tail>.*)$",
        r"a.*b.*$",
        r"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa.*$",
    ] {
        let a = format!("x.replace(/{pattern}/,f)");
        let b = format!("x.replace(/{pattern}/u,f)");
        assert!(
            !matches!(unicode17_intrinsic_equivalence([&a, &b]), Ok(Some(_))),
            "{pattern}"
        );
    }
    for a in [
        "x.split(/a.*$/)",
        "x.match(/a.*$/g)",
        "x.replaceAll(/a.*$/g,f)",
        "x.replace(/a.*$/i,f)",
        "/a.*$/s.exec(x)",
        "/a.*$/m.test(x)",
        "const r=/a.*$/; x.replace(r,f); r.unicode",
    ] {
        let b = a.replace("$/", "$/u");
        assert!(
            !matches!(unicode17_intrinsic_equivalence([a, &b]), Ok(Some(_))),
            "{a}"
        );
    }
}

#[test]
fn deletion_reuses_run_coverage_without_assuming_equal_match_counts() {
    for atom in [r"[^\w-]", "[^a-z ]", r"\D", r"\S", r"\W", "."] {
        let plain = format!("s.replaceAll(/{atom}/g,'')");
        let unicode = plain.replace("/g,", "/gu,");
        for sources in [[plain.as_str(), unicode.as_str()], [&unicode, &plain]] {
            assert!(regexp_intrinsic_equivalence(sources).unwrap().is_none());
            let proof = string_intrinsic_equivalence(sources).unwrap().unwrap();
            assert_eq!(proof.canonical, plain);
            let row = &json!(proof.sites)[0];
            assert_eq!(row["run_model"], "unicode-runs-v1");
            for (i, source) in sources.iter().enumerate() {
                let start = source.find("''").unwrap();
                assert_eq!(row["empty_replacements"][i], json!([start, start + 2]));
            }
        }
    }
}

#[test]
fn deletion_requires_one_unconditional_atom_and_inline_empty_substitution() {
    for src in [
        r"x.replaceAll(/[^a]/g,'_')",
        r"x.replaceAll(/[^a]/g,'$&')",
        r"x.replaceAll(/[^a]/g,empty)",
        r"x.replaceAll(/[^a]/g,()=>'')",
        r"x.replaceAll(/[^a]/g,...[''])",
        r"x.replaceAll(/[^a]/g,'',other)",
        r"x.replaceAll(/[^a]/gi,'')",
        r"x.replaceAll(/[^\uD800]/g,'')",
        r"x.replaceAll(/[^\uD800-\uDFFF]/g,'')",
        r"x.replaceAll(/[^\W]/g,'')",
        r"x.replaceAll(/[^a]./g,'')",
        r"x.replaceAll(/[^a]{2}/g,'')",
        r"x.replaceAll(/[^a]$/g,'')",
        r"x.replaceAll(/([^a])/g,'')",
        r"x.replace(/[^a]/g,'')",
        r"x.match(/[^a]/g)",
        r"const re=/[^a]/g;x.replaceAll(re,'')",
    ] {
        let other = if src.contains("/gi") {
            src.replace("/gi", "/giu")
        } else {
            src.replace("/g", "/gu")
        };
        assert_ne!(src, other);
        assert!(
            unicode17_intrinsic_equivalence([src, &other])
                .unwrap()
                .is_none(),
            "{src}"
        );
    }
}
