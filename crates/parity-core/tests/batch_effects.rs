use parity_core::{BATCH_PROVIDER, ProjectFile, batch_effects, batch_entries};
use serde_json::{Value, json};
use std::collections::BTreeMap;

const HOOK: &str = r#"import {useState} from "react";
export function useOpened() {
    const [opened, setOpened] = useState();
    const current = opened !== undefined && opened.ready;
    return {document: current ? opened.document : undefined};
}"#;
const VIEW: &str = r#"import {useState as state,useEffect as effect,useRef} from "react";
import {useOpened as useDocument} from "./hook";
import {pages as read} from "./reader";
export function Viewer() {
    const {document: doc} = useDocument();
    const [enabled, enable] = state(false);
    const [status, update] = state();
    const previous = useRef(undefined);
    effect(function load() {
        if (!doc || !enabled || previous.current === doc) return undefined;
        const control = new AbortController();
        async function run(file) {
            const result = await read(file, function page(n) { update({document:file,progress:n}); }, control.signal);
            finish(result);
        }
        void run(doc);
        return function cancel(){control.abort()};
    }, [doc,enabled]);
}"#;
const READER: &str = r"export async function pages(file,notify,signal){
    for(let i=1;i<=file.numPages;i++){
        signal.throwIfAborted();
        notify(i);
        const page=await file.getPage(i);
    }
}";

fn candidate() -> String {
    format!(
        "import {{processBatch,range}} from './helper';{}",
        READER.replace(
            "for(let i=1;i<=file.numPages;i++)",
            "for await(const i of processBatch(range(1,file.numPages+1)))"
        )
    )
}

fn tree<'a>(hook: &'a str, view: &'a str, reader: &'a str) -> BTreeMap<String, ProjectFile<'a>> {
    [
        ("hook.js", hook),
        ("viewer.js", view),
        ("reader.js", reader),
        ("helper.js", BATCH_PROVIDER),
    ]
    .into_iter()
    .map(|(path, text)| {
        (
            path.to_owned(),
            ProjectFile {
                path,
                text: Some(text),
            },
        )
    })
    .collect()
}

fn inspect(view: &str, hook: &str, reader: &str) -> Value {
    let a = tree(HOOK, VIEW, READER);
    let b = tree(hook, view, reader);
    let entries = batch_entries("reader.js", [READER, reader], &b).unwrap();
    json!(batch_effects("viewer.js", [&a, &b], &entries).unwrap_or_default())
}

#[test]
fn connects_an_unchanged_view_to_its_reader_and_hook() {
    let links = inspect(VIEW, HOOK, &candidate());
    let link = &links[0];
    assert_eq!(link["batch_index"], 0);
    assert_eq!(link["checks_cache"], true);
    assert_eq!(link["requires_enabled"], true);
    assert_eq!(link["component"], "Viewer");
    for (key, source, expected) in [
        (&link["sites"][0]["page_request"], READER, "file.getPage(i)"),
        (&link["sites"][0]["cleanup"], VIEW, "control.abort()"),
        (
            &link["sites"][1]["progress"]["update"],
            VIEW,
            "update({document:file,progress:n})",
        ),
        (
            &link["sites"][1]["document_hook"]["state"],
            HOOK,
            "useState()",
        ),
    ] {
        let [lo, hi] = [0, 1].map(|k: usize| usize::try_from(key[k].as_u64().unwrap()).unwrap());
        assert_eq!(&source[lo..hi], expected);
    }
}

#[test]
fn rejects_unbound_or_reordered_effect_operations() {
    for (a, b) in [
        ("from \"react\"", "from \"pretend\""),
        ("pages as read", "other as read"),
        ("if (!doc", "if (doc"),
        ("|| !enabled", "&& !enabled"),
        ("state(false)", "state(true)"),
        ("previous.current === doc", "previous.current !== doc"),
        ("useRef(undefined)", "useRef(doc)"),
        ("[doc,enabled]", "[enabled]"),
        ("new AbortController()", "new Other()"),
        ("Viewer()", "Viewer(AbortController)"),
        ("void run(doc)", "void run(other)"),
        ("control.abort()", "other.abort()"),
        ("control.signal", "other.signal"),
        ("read(file,", "read(doc,"),
        ("function page(n)", "function page(n=0)"),
        ("function page(n)", "async function page(n)"),
        ("progress:n", "progress:n+1"),
        ("update({", "enable({"),
        ("update({", "side(); update({"),
        ("document:file", "document:other"),
        ("finish(result);", "let read;"),
        ("finish(result);", "eval('');"),
        ("const result", "await other(); const result"),
        ("return function cancel()", "return async function cancel()"),
    ] {
        let changed = VIEW.replace(a, b);
        assert_ne!(changed, VIEW);
        assert_eq!(
            inspect(&changed, HOOK, &candidate()),
            json!([]),
            "{a} -> {b}"
        );
    }
}

#[test]
fn mount_and_request_must_have_real_dataflow() {
    for (a, b) in [
        ("useState();", "useState({});"),
        ("from \"react\"", "from \"fake\""),
        ("opened !==", "opened ==="),
        ("&& opened", "|| opened"),
        (" : undefined", " : fallback"),
        ("useOpened()", "useOpened(undefined)"),
        ("document:", "other:"),
        ("const current", "if (test) return {}; const current"),
    ] {
        let changed = HOOK.replace(a, b);
        assert_ne!(changed, HOOK);
        assert_eq!(
            inspect(VIEW, &changed, &candidate()),
            json!([]),
            "{a} -> {b}"
        );
    }
    for (a, b) in [
        ("notify(i);", "await notify(i);"),
        ("const page=", "stop(); const page="),
        ("getPage(i)", "getPage(0)"),
        ("file.getPage", "other.getPage"),
        ("await file", "file"),
    ] {
        assert_eq!(inspect(VIEW, HOOK, &candidate().replace(a, b)), json!([]));
    }
    let old = tree(HOOK, VIEW, READER);
    let new_text = candidate();
    let new = tree(HOOK, VIEW, &new_text);
    let entries = batch_entries("reader.js", [READER, &new_text], &new).unwrap();
    let stale = tree(HOOK, VIEW, "changed()");
    assert!(
        batch_effects("viewer.js", [&old, &stale], &entries)
            .unwrap()
            .is_empty()
    );
}
