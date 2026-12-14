use super::{Bytes, exported, range, server::key};
use crate::frontend::emitted_jsx::{inspect, name};
use oxc_ast::ast::{BindingPattern, Function};
use oxc_span::{GetSpan, Span};
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};

type Fields = BTreeMap<String, Bytes>;
type Exports = BTreeMap<String, (Span, Fields)>;

#[derive(Serialize)]
pub struct ComponentTarget {
    pub export: String,
    pub declarations: [Bytes; 2],
    pub fields: [Fields; 2],
}

fn properties(f: &Function<'_>) -> Option<Fields> {
    let mut fields = Fields::new();
    if let Some(param) = f.params.items.first()
        && let BindingPattern::ObjectPattern(object) = &param.pattern
    {
        for property in &object.properties {
            if let Some(k) = name(&property.key).and_then(key)
                && !k.as_bytes()[0].is_ascii_digit()
            {
                fields
                    .entry(k.to_owned())
                    .or_insert_with(|| range(property.key.span()));
                if fields.len() > 48 {
                    return None;
                }
            }
        }
    }
    Some(fields)
}

fn inventory(text: &str) -> Option<Exports> {
    inspect(text, |program, _| {
        Some(
            exported(program)
                .filter_map(|f| {
                    if f.r#async || f.params.rest.is_some() || f.params.items.len() > 6 {
                        return None;
                    }
                    let id = key(f.id.as_ref()?.name.as_str())?;
                    if !id.as_bytes().first()?.is_ascii_uppercase() {
                        return None;
                    }
                    Some((id.to_owned(), (f.span, properties(f)?)))
                })
                .collect(),
        )
    })
    .ok()
    .flatten()
}

#[must_use]
pub fn component_targets(sources: [&str; 2]) -> Vec<ComponentTarget> {
    let [Some(a), Some(mut b)] = sources.map(inventory) else {
        return vec![];
    };
    let mut changed = Vec::new();
    let mut shared = Vec::new();
    for (export, (left, x)) in a {
        let Some((right, y)) = b.remove(&export) else {
            continue;
        };
        if x.keys().chain(y.keys()).collect::<BTreeSet<_>>().len() > 48 {
            continue;
        }
        let target = ComponentTarget {
            export,
            declarations: [range(left), range(right)],
            fields: [x, y],
        };
        if left.source_text(sources[0]) != right.source_text(sources[1]) {
            changed.push(target);
            if changed.len() == 2 {
                break;
            }
        } else if shared.len() < 2 {
            shared.push(target);
        }
    }
    changed.extend(shared.into_iter().take(2 - changed.len()));
    changed
}

#[cfg(test)]
mod tests {
    use super::component_targets;

    #[test]
    fn keys_follow_outer_property_names_and_utf8_spans() {
        let a = "const π=1; export function Card({items:xs=[], enabled, label:{text}, key, ref, ['unused']:u, ...rest}){}";
        let b =
            "export function Card({enabled:show, title='untitled', __proto__:q, constructor:c}){}";
        let plans = component_targets([a, b]);
        let [p] = plans.as_slice() else { panic!() };
        assert_eq!(p.export, "Card");
        for ((fields, source), expected) in p
            .fields
            .iter()
            .zip([a, b])
            .zip([&["enabled", "items", "label"][..], &["enabled", "title"]])
        {
            assert_eq!(fields.keys().collect::<Vec<_>>(), expected);
            for (k, &[lo, hi]) in fields {
                assert_eq!(k, &source[lo as usize..hi as usize]);
            }
        }
        let rev = component_targets([b, a]);
        assert_eq!(rev[0].fields[0], p.fields[1]);
        assert_eq!(rev[0].declarations[1], p.declarations[0]);
    }

    #[test]
    fn prioritize_changed_declarations_and_reject_unsafe_shapes() {
        let common = "export function A(){} export function B(){} export async function C(){} export function* D(){} export function lower(){} export function E(...x){}";
        let left = format!("{common} export function View(){{return 1}}");
        let right = format!("{common} export function View(){{return 2}}");
        let found = component_targets([&left, &right]);
        assert_eq!(
            found.iter().map(|p| p.export.as_str()).collect::<Vec<_>>(),
            ["View", "A"]
        );
        let excluded = &common[common.find("export async").unwrap()..];
        assert!(component_targets([excluded, excluded]).is_empty());
        assert!(component_targets([common, "export function A({"]).is_empty());
    }

    #[test]
    fn bound_distinct_input_fields_across_revisions() {
        let source = |start| {
            let names = (start..start + 25)
                .map(|n| format!("k{n}"))
                .collect::<Vec<_>>()
                .join(",");
            format!("export function View({{{names}}}){{}}")
        };
        assert_eq!(component_targets([&source(0), &source(23)]).len(), 1);
        assert!(component_targets([&source(0), &source(24)]).is_empty());
    }
}
