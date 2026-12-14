use parity_core::capture_trial;

#[test]
fn literal_and_bound_patterns_retain_source_ranges_and_utf16_inputs() {
    let first =
        "const title='😀'; const re=/(?<name>abc)?(.)/; export function get(x){return re.exec(x)}";
    let second = "export function get(y){return /(?<name>abc)?(.)/u.exec(y)}";
    let result = capture_trial([first, second]).unwrap();
    assert_eq!(result.export, "get");
    for input in [
        vec![],
        vec![0xd800],
        vec![0xdc00],
        vec![0xd800, 0xdc00],
        vec![97, 98, 99, 97],
    ] {
        assert!(result.inputs.contains(&input));
    }
    assert_eq!(
        result.inputs,
        capture_trial([second, first]).unwrap().inputs
    );
    let sites = serde_json::to_value(result.sites).unwrap();
    for (i, source) in [first, second].iter().enumerate() {
        let [a, b] =
            [0, 1].map(|n| usize::try_from(sites[i]["pattern"][n].as_u64().unwrap()).unwrap());
        assert_eq!(
            &source[a..b],
            if i == 0 {
                "/(?<name>abc)?(.)/"
            } else {
                "/(?<name>abc)?(.)/u"
            }
        );
    }
}

#[test]
fn rejects_ambiguous_calls_bindings_initialization_and_output_shapes() {
    let base = "export function f(x){return /(.)/.exec(x)}";
    for candidate in [
        "export function f(x){return /(.)/d.exec(x)}",
        "export function f(x){return /(.)/u.test(x)}",
        "export function f(x){return /(.)/u.exec(x)?.[0]}",
        "export function f(x){return /(.)/u.exec(x.trim())}",
        "export function f(x){return /(.)/u.exec(...x)}",
        "export function f(x){return /(.)/u.exec(y)}",
        "export function f(x){return /(.)/u.exec?.(x)}",
        "export function f(x){return x.exec(x)}",
        "export function f(x){return x && /(.)/u.exec(x)}",
        "export async function f(x){return /(.)/u.exec(x)}",
        "export function f(x=''){return /(.)/u.exec(x)}",
        "const p=/./u; export function f(x){let p=x;return p.exec(x)}",
        "import 'init'; export function f(x){return /(.)/u.exec(x)}",
        "const k = setup(); export function f(x){return /(.)/u.exec(x)}",
        "let re=/./u; export function f(x){return re.exec(x)} function assign(){re=1}",
        "export function f(x){return /(.)/.exec(x)}",
        "export function g(x){return /(.)/u.exec(x)}",
    ] {
        assert!(capture_trial([base, candidate]).is_none(), "{candidate}");
    }
}
