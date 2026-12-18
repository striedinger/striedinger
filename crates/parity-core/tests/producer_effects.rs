use parity_core::producer_effects;
use serde_json::{Value, json};

fn task(body: &str) -> String {
    format!("export async function task(text){{{body}}}")
}

fn forecasts(a: &str, b: &str) -> Value {
    json!(producer_effects([&task(a), &task(b)]).unwrap())
}

#[test]
fn distinguish_read_call_and_rejection() {
    let plan = forecasts("await log.save(text);", "await log.edit(text);");
    let cases = plan["cases"].as_array().unwrap();
    assert_eq!(cases.len(), 3);
    assert_eq!(
        cases[0]["original"],
        json!({
            "events":[{"read":{"global":"log","property":"save"}},{"call":{"global":"log","property":"save","arguments":["sample"]}}],
            "completion":"fulfilled_undefined"
        })
    );
    for item in &cases[1..] {
        assert_eq!(item["original"]["completion"], "rejected_token");
    }
    assert_eq!(cases[2]["original"]["events"].as_array().unwrap().len(), 1);
    let plan = forecasts("await log.save('a',text);", "await log.save(text,'a');");
    assert_eq!(plan["cases"].as_array().unwrap().len(), 2);
    assert_eq!(
        plan["cases"][0]["candidate"]["events"][1]["call"]["arguments"],
        json!(["sample", "a"])
    );
}

#[test]
fn preserve_order_and_abrupt_finally() {
    let plan = forecasts(
        "try{await log.save(text)}finally{return false}",
        "try{await log.save(text)}finally{return true}",
    );
    for case in plan["cases"].as_array().unwrap() {
        assert_eq!(case["original"]["events"], case["candidate"]["events"]);
        assert_eq!(case["original"]["completion"], "fulfilled_false");
        assert_eq!(case["candidate"]["completion"], "fulfilled_true");
    }
    let plan = forecasts(
        "await a.save(text);await b.save(text);",
        "await b.save(text);await a.save(text);",
    );
    assert_eq!(plan["cases"][0]["globals"], json!(["a", "b"]));
    assert_eq!(
        plan["cases"][0]["original"]["events"][2]["read"]["global"],
        "b"
    );
    assert_eq!(
        plan["cases"][1]["original"]["events"]
            .as_array()
            .unwrap()
            .len(),
        2
    );
    let plan = forecasts("await bus.send(unknown())", "return false;");
    assert_eq!(plan["cases"].as_array().unwrap().len(), 1);
    assert_eq!(plan["cases"][0]["host"]["service"], "throw_on_read");
}

#[test]
fn unsupported_paths_never_supply_evidence() {
    let old = task("await log.save(text);");
    for new in [
        old.clone(),
        format!("init();{old}"),
        format!("import 'other';{old}"),
        old.replace("task(text)", "task(log)"),
        old.replace("task(text)", "task(text,x)"),
        old.replace("function task", "function* task"),
        old.replace("task(text)", "task(text='')"),
        old.replace("task(text)", "task(...text)"),
        task("const log=text;await log.edit(text);"),
        task("await log[text](text);"),
        task("eval(text);"),
        task("while(true){}"),
        task(&"if(true){}".repeat(520)),
    ] {
        assert!(producer_effects([&old, &new]).unwrap().is_none(), "{new}");
    }
    assert!(producer_effects([&old, "export {"]).is_err());
}
