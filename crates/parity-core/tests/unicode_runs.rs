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
