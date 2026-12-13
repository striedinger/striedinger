use parity_core::{BATCH_PROVIDER, ProjectFile, batch_entries};
use serde_json::{Value, json};

const ORIGINAL: &str = "export async function read(file, notify, signal) { const pages=[]; for(let i=1;i<=file.numPages;i++){signal.throwIfAborted();notify(i);later();}}";
const CANDIDATE: &str = "import {processBatch as batch,range as count} from './helper';export async function read(file, notify, signal) { const pages=[]; for await(const i of batch(count(1,file.numPages+1))){signal.throwIfAborted();notify(i);later();}}";

fn check(left: &str, right: &str, provider: &str) -> Value {
    let files = [(
        "helper.js".to_owned(),
        ProjectFile {
            path: "helper.js",
            text: Some(provider),
        },
    )]
    .into_iter()
    .collect();
    json!(batch_entries("view.js", [left, right], &files).unwrap_or_default())
}

#[test]
fn observation_is_bound_to_the_first_effect_in_both_exports() {
    let result = check(ORIGINAL, CANDIDATE, BATCH_PROVIDER);
    assert_eq!(
        result[0]["input"],
        json!({"sequence":"pages","arity":3,"source_parameter":0,"callback_parameter":1,"signal_parameter":2})
    );
    for (i, text) in [ORIGINAL, CANDIDATE].iter().enumerate() {
        for (field, expected) in [
            ("operation", "notify(i)"),
            ("abort_check", "signal.throwIfAborted()"),
        ] {
            let span = &result[0]["prefixes"][i][field];
            let [start, end] =
                [0, 1].map(|j: usize| usize::try_from(span[j].as_u64().unwrap()).unwrap());
            assert_eq!(&text[start..end], expected);
        }
    }
    for (a, b) in [
        ("notify(i)", "notify(1)"),
        ("notify(i)", "notify?.(i)"),
        ("notify(i)", "notify(i+1)"),
        ("notify(i)", "file(i)"),
        ("notify(i)", "signal(i)"),
        ("later()", "let notify"),
        ("later()", "let i"),
        ("later()", "var signal"),
        ("const pages=[]", "const pages=init()"),
        ("signal.throwIfAborted();", ""),
        ("signal.throwIfAborted()", "signal.throwIfAborted(i)"),
        ("signal.throwIfAborted()", "await signal.throwIfAborted()"),
        ("notify, signal", "notify, signal = init()"),
        ("function read", "function* read"),
        ("later()", "eval('')"),
    ] {
        let left = ORIGINAL.replace(a, b);
        let right = CANDIDATE.replace(a, b);
        assert_eq!(
            check(&left, CANDIDATE, BATCH_PROVIDER),
            json!([]),
            "{a} -> {b}"
        );
        assert_eq!(
            check(ORIGINAL, &right, BATCH_PROVIDER),
            json!([]),
            "{a} -> {b}"
        );
    }
}

#[test]
fn first_item_and_provider_cannot_be_guessed_from_names() {
    for (a, b) in [
        ("i=1", "i=2"),
        ("i<=", "i<"),
        ("file.numPages", "file.length"),
        ("i<=", "j<="),
        ("let i", "var i"),
    ] {
        assert_eq!(
            check(&ORIGINAL.replace(a, b), CANDIDATE, BATCH_PROVIDER),
            json!([])
        );
    }
    for (a, b) in [
        ("processBatch", "unrelated"),
        ("range as", "processBatch as"),
        ("count(1", "count(2"),
        ("numPages+1", "numPages"),
        ("numPages+1", "numPages+1,0"),
        ("const pages=[]", "const batch=[]"),
        ("for await", "for"),
        ("helper", "unknown"),
        ("batch(count", "batch?.(count"),
        ("file.numPages", "notify.numPages"),
    ] {
        assert_eq!(
            check(ORIGINAL, &CANDIDATE.replace(a, b), BATCH_PROVIDER),
            json!([]),
            "{a} -> {b}"
        );
    }
    let modified = BATCH_PROVIDER.replace("yield item;", "yield 2;");
    assert_ne!(BATCH_PROVIDER, modified);
    assert_eq!(check(ORIGINAL, CANDIDATE, &modified), json!([]));
}

#[test]
fn an_unvisited_suffix_can_change_but_the_signal_and_callback_must_be_distinct() {
    let pair = [ORIGINAL, CANDIDATE].map(|s| s.replace("notify(i)", "signal(i)"));
    assert_eq!(check(&pair[0], &pair[1], BATCH_PROVIDER), json!([]));
    let tail = CANDIDATE.replace("later()", "throw new Error()");
    assert_eq!(check(ORIGINAL, &tail, BATCH_PROVIDER)[0]["export"], "read");
}
