use super::js;
use parity_core::{Domain, Expr, Layout, RecordPath, Value};
use serde_json::{Value as Json, json};
use std::{collections::BTreeSet, fmt::Write};

fn root(parameter: usize) -> RecordPath {
    RecordPath {
        parameter,
        fields: Vec::new(),
    }
}

pub(super) fn describe(report: &mut Json, layout: &Layout) -> Vec<Domain> {
    if !layout.predicates().is_empty() {
        report["semantic_model"] = json!("string-predicate-v1");
        report["string_predicates"] = json!(layout.predicates());
        report["assumptions"].as_array_mut().expect("array").push(json!("Every argument ranges over binary64 numbers, booleans, null and undefined. String predicate arguments additionally admit every UTF-16 string and are observed only by the reported strict equality test."));
        report["input_domain"] = json!(
            (0..layout.arity())
                .map(|i| if layout.predicates().contains_key(&i) {
                    json!("number-boolean-null-undefined-string")
                } else {
                    json!(Domain::Modeled)
                })
                .collect::<Vec<_>>()
        );
        return layout.slots().iter().map(|s| s.domain).collect();
    }
    report["semantic_model"] = json!("immutable-records-v1");
    report["record_layout"] = json!(layout);
    report["resource_budget"]["projection_slots"] = json!(4);
    report["resource_budget"]["field_depth"] = json!(8);
    report["resource_budget"]["key_bytes"] = json!(64);
    report["assumptions"].as_array_mut().expect("array").push(json!("Baseline record paths are frozen null-prototype data records without getters or proxies. Optional records may be absent or undefined, never null. Scalar leaves and other arguments range over all binary64 numbers, booleans, null and undefined. Missing leaves read as undefined."));
    if !layout.arrays().is_empty() {
        report["assumptions"].as_array_mut().expect("array").push(json!("Paths listed in record_layout.arrays are frozen null-prototype arrays of any length with primitive indexed data properties. Holes and out-of-range reads yield undefined. Length and inherited properties are unobserved."));
    }
    let inputs: Vec<_> = (0..layout.arity())
        .map(|i| {
            let path = root(i);
            let array = layout.arrays().contains(&path);
            if array && layout.presence(&path).is_some() {
                json!("array-undefined")
            } else if array {
                json!("array")
            } else if layout.presence(&path).is_some() {
                json!("record-undefined")
            } else if layout.records().contains(&path) {
                json!("record")
            } else {
                json!(Domain::Modeled)
            }
        })
        .collect();
    report["input_domain"] = json!(inputs);
    layout.slots().iter().map(|s| s.domain).collect()
}

pub(super) fn projection(layout: &Layout) -> String {
    let slots: Vec<_> = layout
        .slots()
        .iter()
        .map(|slot| {
            let mut read = format!("args[{}]", slot.path.parameter);
            for key in &slot.path.fields {
                let _ = write!(read, "?.[{}]", json!(key));
            }
            if let Some(label) = layout.predicates().get(&slot.path.parameter) {
                let _ = write!(read, " === {}", json!(label));
            }
            if slot.presence {
                read.push_str(" !== undefined");
            }
            read
        })
        .collect();
    format!("[{}]", slots.join(","))
}

pub(super) fn arguments(layout: &Layout, values: &[Value]) -> Result<(Json, String), String> {
    let mut inputs = Vec::new();
    let mut literals = Vec::new();
    for i in 0..layout.arity() {
        let (value, literal) = reconstruct(layout, values, &root(i))?;
        inputs.push(value);
        literals.push(literal);
    }
    Ok((Json::Array(inputs), literals.join(",")))
}

fn reconstruct(
    layout: &Layout,
    values: &[Value],
    path: &RecordPath,
) -> Result<(Json, String), String> {
    if !layout.records().contains(path) {
        let index = layout
            .slots()
            .iter()
            .position(|slot| slot.path == *path)
            .ok_or("missing leaf")?;
        let value = if let Some(label) = layout.predicates().get(&path.parameter) {
            match values[index] {
                Value::Boolean(true) => Value::String(*label),
                Value::Boolean(false) => Value::Undefined,
                _ => return Err("invalid predicate input".into()),
            }
        } else {
            values[index]
        };
        return Ok((json!(value), js(&Expr::Literal(value))));
    }
    if let Some(i) = layout.presence(path) {
        match values[i] {
            Value::Boolean(true) => (),
            Value::Boolean(false) => return Ok((json!(Value::Undefined), "undefined".into())),
            _ => return Err("invalid presence slot".into()),
        }
    }
    let children: BTreeSet<_> = layout
        .records()
        .iter()
        .chain(layout.slots().iter().map(|s| &s.path))
        .filter(|next| {
            next.parameter == path.parameter
                && next.fields.len() == path.fields.len() + 1
                && next.fields.starts_with(&path.fields)
        })
        .collect();
    let mut fields = json!({});
    let mut literals = Vec::new();
    for child in children {
        let key = child.fields.last().ok_or("missing property")?;
        let (value, literal) = reconstruct(layout, values, child)?;
        if value["kind"] != "undefined" {
            fields[key] = value;
            literals.push(format!("[{}]:{literal}", json!(key)));
        }
    }
    let (kind, target) = if layout.arrays().contains(path) {
        ("array", "Object.setPrototypeOf([],null)")
    } else {
        ("record", "Object.create(null)")
    };
    Ok((
        json!({"kind":kind,"fields":fields}),
        format!(
            "Object.freeze(Object.assign({target},{{{}}}))",
            literals.join(",")
        ),
    ))
}
