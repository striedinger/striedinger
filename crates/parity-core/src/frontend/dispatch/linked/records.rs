use super::{ExecTarget, exported, range};
use crate::frontend::emitted_jsx::{read, stable};
use oxc_ast::{
    AstKind,
    ast::{BindingPattern, Expression, Function, Program, Statement},
};
use oxc_semantic::{Scoping, Semantic};
use oxc_span::Span;
use serde::Serialize;
use std::collections::BTreeMap;

const LIMIT: usize = 8;
type Bytes = [u32; 2];
type Fields = BTreeMap<String, Site>;
pub(super) type Inventory = BTreeMap<u32, Fields>;

#[derive(Clone, Copy, Serialize)]
struct Via {
    declaration: Bytes,
    call: Bytes,
    position: usize,
}

#[derive(Clone, Copy, Serialize)]
pub(super) struct Site {
    property: Bytes,
    #[serde(skip_serializing_if = "Option::is_none")]
    via: Option<Via>,
}

#[derive(Serialize)]
pub(super) struct Candidate {
    key: String,
    sites: [Option<Site>; 2],
}

fn slot(scope: &Scoping, f: &Function<'_>, position: usize) -> Option<u32> {
    let BindingPattern::BindingIdentifier(id) = &f.params.items.get(position)?.pattern else {
        return None;
    };
    stable(scope, id)
}

fn property<'a>(kind: AstKind<'a>, text: &str, scope: &Scoping) -> Option<(u32, &'a str, Span)> {
    let (object, key, span) = match kind {
        AstKind::StaticMemberExpression(m) => {
            let name = m.property.name.as_str();
            if m.property.span.source_text(text) != name {
                return None;
            }
            (&m.object, name, m.property.span)
        }
        AstKind::ComputedMemberExpression(m) => {
            let Expression::StringLiteral(literal) = &m.expression else {
                return None;
            };
            let name = literal.value.as_str()?;
            let raw = literal.span.source_text(text);
            if raw.get(1..raw.len() - 1)? != name {
                return None;
            }
            (&m.object, name, literal.span)
        }
        _ => return None,
    };
    if key.len() > 64
        || key.starts_with("__")
        || key.as_bytes().first()?.is_ascii_digit()
        || matches!(
            key,
            "constructor"
                | "prototype"
                | "toString"
                | "valueOf"
                | "hasOwnProperty"
                | "toLocaleString"
                | "propertyIsEnumerable"
                | "isPrototypeOf"
        )
        || !key
            .bytes()
            .all(|c| c.is_ascii_alphanumeric() || matches!(c, b'_' | b'$'))
    {
        return None;
    }
    Some((read(scope, object)?, key, span))
}

pub(super) fn inventory(text: &str, program: &Program<'_>, sem: &Semantic<'_>) -> Inventory {
    let scope = sem.scoping();
    let roots: BTreeMap<_, _> = exported(program)
        .filter_map(|f| {
            if f.r#async || f.params.rest.is_some() || f.params.items.len() != 1 {
                return None;
            }
            Some((slot(scope, f, 0)?, f.span.start))
        })
        .collect();
    if roots.is_empty() {
        return Inventory::new();
    }
    let helpers: BTreeMap<_, _> = program
        .body
        .iter()
        .filter_map(|s| {
            let Statement::FunctionDeclaration(f) = s else {
                return None;
            };
            if f.r#async || f.generator {
                return None;
            }
            Some((stable(scope, f.id.as_ref()?)?, f))
        })
        .collect();
    let mut fields = Inventory::new();
    let mut hops = BTreeMap::<u32, Vec<(u32, Via)>>::new();
    for node in sem.nodes().iter() {
        if let Some((id, name, span)) = property(node.kind(), text, scope) {
            let keys = fields.entry(id).or_default();
            keys.entry(name.to_owned()).or_insert(Site {
                property: range(span),
                via: None,
            });
            if keys.len() > LIMIT {
                keys.pop_last();
            }
        }
        let AstKind::CallExpression(call) = node.kind() else {
            continue;
        };
        let Some(f) = read(scope, &call.callee).and_then(|id| helpers.get(&id)) else {
            continue;
        };
        for (position, arg) in call.arguments.iter().take(LIMIT).enumerate() {
            let Some(expr) = arg.as_expression() else {
                break;
            };
            let Some(id) = read(scope, expr).filter(|id| roots.contains_key(id)) else {
                continue;
            };
            let calls = hops.entry(id).or_default();
            if calls.len() < LIMIT
                && let Some(param) = slot(scope, f, position)
            {
                calls.push((
                    param,
                    Via {
                        declaration: range(f.span),
                        call: range(call.span),
                        position,
                    },
                ));
            }
        }
    }
    let mut out = Inventory::new();
    for (id, start) in roots {
        let mut keys = fields.remove(&id).unwrap_or_default();
        for (param, via) in hops.remove(&id).unwrap_or_default() {
            if let Some(members) = fields.get(&param) {
                for (k, site) in members {
                    keys.entry(k.clone()).or_insert(Site {
                        via: Some(via),
                        ..*site
                    });
                }
            }
        }
        out.insert(start, keys);
    }
    out
}

pub(super) fn attach(target: &mut ExecTarget, original: &mut Inventory, candidate: &mut Inventory) {
    let mut paired = BTreeMap::<String, [Option<Site>; 2]>::new();
    for (i, side) in [original, candidate].into_iter().enumerate() {
        if let Some(keys) = side.remove(&target.declarations[i][0]) {
            for (k, site) in keys {
                paired.entry(k).or_default()[i] = Some(site);
            }
        }
    }
    target.records = paired
        .into_iter()
        .take(LIMIT)
        .map(|(key, sites)| Candidate { key, sites })
        .collect();
}

#[cfg(test)]
mod tests {
    use super::super::exec_targets;

    fn keys(body: &str) -> Vec<String> {
        let text = format!("export function run(x){{{body}}} /z/;");
        let changed = text.replace("/z/", "/z/u");
        exec_targets([&text, &changed])
            .remove(0)
            .records
            .into_iter()
            .map(|k| k.key)
            .collect()
    }

    #[test]
    fn resolved_properties_have_reproducible_byte_locations() {
        let a = r#"function f(a,b){return b["$q"]} export function run(x){void "π"; f(0,x); return /z/.test(x.name)}"#;
        let b = "export function run(y){return /z/u.test(y.id)}";
        for sources in [[a, b], [b, a]] {
            let plan = exec_targets(sources).remove(0);
            assert_eq!(plan.records.len(), 3);
            let index = usize::from(sources[0] == b);
            let via = &plan.records[0];
            assert!(via.sites[1 - index].is_none());
            let site = via.sites[index].unwrap();
            let cut = |[lo, hi]: [u32; 2]| &a[lo as usize..hi as usize];
            assert_eq!(cut(site.property), r#""$q""#);
            let hop = site.via.unwrap();
            assert_eq!(hop.position, 1);
            assert_eq!(cut(hop.call), "f(0,x)");
            assert_eq!(cut(hop.declaration), r#"function f(a,b){return b["$q"]}"#);
            assert_eq!(plan.records[1].key, "id");
            assert_eq!(plan.records[2].key, "name");
        }
    }

    #[test]
    fn discovery_excludes_unstable_bindings_and_ambiguous_keys() {
        assert_eq!(
            keys(
                r#"x.foo;x?.bar;x["$k"];x['__proto__'];x.constructor;x['1a'];x[a];x['\x71'];x.\u0071; function nested(x){return x.inner}"#
            ),
            ["$k", "bar", "foo"]
        );
        assert_eq!(keys("x.a; x = {}; x.b"), Vec::<String>::new());
        assert_eq!(
            keys("x.j;x.h;x.a;x.i;x.b;x.g;x.f;x.e;x.d;x.c;x.c"),
            ["a", "b", "c", "d", "e", "f", "g", "h"]
        );
        for body in [
            "f(...args,x)",
            "f(x);f=other",
            "g(x)",
            "f(1,2,3,4,5,6,7,8,x)",
        ] {
            let a = format!(
                "function f(y,z){{return y.k+z.q}} function g(x){{return f(x)}} export function run(x){{{body}}} /z/;"
            );
            assert!(
                exec_targets([&a, &a.replace("/z/", "/z/u")])[0]
                    .records
                    .is_empty()
            );
        }
    }
}
