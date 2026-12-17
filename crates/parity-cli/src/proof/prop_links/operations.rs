use super::{Json, expr, intern, symbol, values};

pub(super) fn render<'a>(e: &'a Json, keys: &mut Vec<&'a str>) -> String {
    if let Some(b) = e.get("binary") {
        let op = match b["op"].as_str() {
            Some("strict_equal") => "strictEqual",
            Some("strict_not_equal") => "strictNotEqual",
            Some("greater_than") => "greaterThan",
            Some("computed_get") => "computedGet",
            Some("multiply") => "multiply",
            Some("divide") => "divide",
            Some("add") => "add",
            _ => unreachable!("binary operator"),
        };
        return format!(
            "(.binary .{op} {} {})",
            expr(&b["left"], keys),
            expr(&b["right"], keys)
        );
    }
    if let Some(t) = e.get("template") {
        let mut acc = format!("(.segment {})", symbol(&t["head"], keys));
        for part in t["parts"].as_array().expect("template parts") {
            acc = format!(
                "(.interpolate {acc} {} {})",
                expr(&part["value"], keys),
                symbol(&part["tail"], keys)
            );
        }
        return acc;
    }
    if let Some(c) = e.get("method") {
        return format!(
            "(.method {} {} {})",
            expr(&c["receiver"], keys),
            symbol(&c["key"], keys),
            values(&c["arguments"], keys)
        );
    }
    if let Some(c) = e.get("apply") {
        return format!(
            "(.applyValue {} {})",
            expr(&c["callee"], keys),
            values(&c["arguments"], keys)
        );
    }
    if let Some(m) = e.get("optional_get") {
        return format!(
            "(.optionalGet {} {})",
            expr(&m["base"], keys),
            symbol(&m["key"], keys)
        );
    }
    if e.get("global_boolean").is_some() {
        return ".globalBoolean".into();
    }
    if e.get("global_math").is_some() {
        return ".globalMath".into();
    }
    let f = e.get("allocation").expect("deferred allocation");
    let slots = super::captures(f);
    let name = symbol(&f["name"], keys);
    let code = symbol(&f["code_sha256"], keys);
    let globals = intern(&f["globals"], keys);
    let arity = f["arity"].as_u64().expect("arity");
    let asynchronous = f["asynchronous"].as_bool().expect("async flag");
    let method = f["method"].as_bool().expect("method flag");
    format!("(.allocation ⟨{name},{code},{arity},{asynchronous},{method},{globals:?}⟩ {slots:?})")
}
