use super::{Bytes, Expr, Files, control, range};
use crate::frontend::{
    emitted_jsx::{
        children, constant, element, fields, imported, inspect, read, record_slot, state,
    },
    project,
};
use oxc_ast::ast::{
    BindingPattern, Declaration, Expression, Function, Program, Statement, VariableDeclarationKind,
};
use oxc_semantic::Semantic;
use oxc_span::GetSpan;
use serde::Serialize;
use std::collections::BTreeMap;

#[derive(Serialize)]
pub(super) struct Owner {
    declaration: Bytes,
    state: Bytes,
    control: Bytes,
    options: Bytes,
    literals: Bytes,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub provider: Option<Provider>,
    pub initial: String,
    pub values: Vec<String>,
    pub panels: Vec<Panel>,
}

struct Options {
    values: Vec<String>,
    literals: Bytes,
    provider: Option<Provider>,
}

#[derive(PartialEq, Serialize)]
pub(super) struct Provider {
    path: String,
    export: String,
    sha256: String,
    literals: Bytes,
}

#[derive(Serialize)]
pub(super) struct Panel {
    pub value: String,
    pub path: String,
    pub export: String,
    condition: Bytes,
    call: Bytes,
}

fn literal(e: Expr<'_>) -> Option<String> {
    let Expression::StringLiteral(s) = e.without_parentheses() else {
        return None;
    };
    let text = s.value.as_str()?;
    (text.len() <= 128).then(|| text.into())
}

pub(super) struct Context<'a, 'b> {
    pub files: &'b Files<'a>,
    pub path: &'b str,
    pub widget: &'b str,
    pub export: &'b str,
}

impl Context<'_, '_> {
    fn target(&self, s: &Semantic<'_>, tag: Expr<'_>) -> Option<(String, String)> {
        let (spec, name) = imported(s, tag)?;
        if name.len() > 256 {
            return None;
        }
        let path = project::resolve(self.files, &BTreeMap::new(), self.path, spec, false).ok()?;
        Some((path, name.into()))
    }

    fn panel<'a>(&self, s: &'a Semantic<'a>, e: Expr<'a>, key: u32) -> Option<Panel> {
        let Expression::ConditionalExpression(branch) = e else {
            return None;
        };
        let Expression::BinaryExpression(test) = branch.test.without_parentheses() else {
            return None;
        };
        if test.operator.as_str() != "==="
            || read(s.scoping(), &test.left)? != key
            || !matches!(
                branch.alternate.without_parentheses(),
                Expression::NullLiteral(_)
            )
        {
            return None;
        }
        let value = literal(&test.right)?;
        let call = branch.consequent.without_parentheses();
        let (tag, _) = element(s, call)?;
        let (path, export) = self.target(s, tag)?;
        Some(Panel {
            value,
            path,
            export,
            condition: range(test.span),
            call: range(call.span()),
        })
    }

    pub fn extract<'a>(
        &self,
        p: &'a Program<'a>,
        s: &'a Semantic<'a>,
        f: &'a Function<'a>,
    ) -> Option<Owner> {
        let mut calls = vec![];
        children(f, s, |e| {
            if let Some((tag, props)) = element(s, e)
                && let Some((path, export)) = self.target(s, tag)
                && path == self.widget
                && export == self.export
            {
                calls.push((e, props));
            }
        })?;
        let [(node, props)] = calls.as_slice() else {
            return None;
        };
        let slot = read(s.scoping(), props.get("value")?)?;
        let setter = read(s.scoping(), props.get("onChange")?)?;
        let cell = f
            .body
            .as_ref()?
            .statements
            .iter()
            .filter_map(|stmt| state(s, stmt))
            .find(|c| c.key == slot && c.setter == setter)?;
        let initial = literal(cell.initial)?;
        let options = props.get("options")?.without_parentheses();
        let Options {
            values,
            literals,
            provider,
        } = self.options_list(s, p, options)?;
        if !values.contains(&initial) {
            return None;
        }
        let mut panels = Vec::new();
        children(f, s, |e| {
            if let Some(panel) = self.panel(s, e, slot) {
                panels.push(panel);
            }
        })?;
        if panels.len() > 16 {
            return None;
        }
        panels.reverse();
        Some(Owner {
            declaration: range(f.span),
            state: cell.site,
            control: range(node.span()),
            options: range(options.span()),
            literals,
            provider,
            initial,
            values,
            panels,
        })
    }

    fn imported_options(&self, path: String, export: String, site: Bytes) -> Option<Options> {
        if path == self.path || path == self.widget {
            return None;
        }
        let text = self.files.get(&path)?.text?;
        let (values, literals) = inspect(text, |program, sem| {
            program.body.iter().find_map(|stmt| {
                let Statement::ExportDeclaration(named) = stmt else {
                    return None;
                };
                let Declaration::VariableDeclaration(decl) = &named.declaration else {
                    return None;
                };
                let [item] = decl.declarations.as_slice() else {
                    return None;
                };
                let BindingPattern::BindingIdentifier(id) = &item.id else {
                    return None;
                };
                if decl.kind != VariableDeclarationKind::Const
                    || id.name.as_str() != export
                    || sem
                        .scoping()
                        .get_resolved_references(id.symbol_id.get()?)
                        .next()
                        .is_some()
                {
                    return None;
                }
                record_slot(sem, id)?;
                array_values(item.init.as_ref()?.without_parentheses(), true)
            })
        })
        .ok()??;
        Some(Options {
            values,
            literals: site,
            provider: Some(Provider {
                path,
                export,
                literals,
                sha256: crate::sha256(text.as_bytes()),
            }),
        })
    }

    fn options_list<'a>(
        &self,
        s: &'a Semantic<'a>,
        p: &'a Program<'a>,
        options: Expr<'a>,
    ) -> Option<Options> {
        let (source, mapped) = if let Some((obj, key, body)) = control::mapping(s, options) {
            let [Statement::ReturnStatement(ret)] = body else {
                return None;
            };
            let Expression::ObjectExpression(record) = ret.argument.as_ref()?.without_parentheses()
            else {
                return None;
            };
            if read(s.scoping(), fields(record)?.get("value")?)? != key {
                return None;
            }
            (obj.without_parentheses(), true)
        } else {
            (options, false)
        };
        let array = if let Expression::Identifier(_) = source {
            if mapped && let Some((path, export)) = self.target(s, source) {
                return self.imported_options(path, export, range(source.span()));
            }
            let slot = read(s.scoping(), source)?;
            p.body.iter().filter_map(constant).find_map(|decl| {
                let BindingPattern::BindingIdentifier(id) = &decl.id else {
                    return None;
                };
                (record_slot(s, id)? == slot
                    && s.scoping()
                        .get_resolved_references(id.symbol_id.get()?)
                        .count()
                        == 1)
                    .then_some(decl.init.as_ref()?.without_parentheses())
            })?
        } else {
            source
        };
        let (values, literals) = array_values(array, mapped)?;
        Some(Options {
            values,
            literals,
            provider: None,
        })
    }
}

fn array_values(array: Expr<'_>, mapped: bool) -> Option<(Vec<String>, Bytes)> {
    let Expression::ArrayExpression(items) = array else {
        return None;
    };
    if !(2..=16).contains(&items.elements.len()) {
        return None;
    }
    let mut values = vec![];
    for item in &items.elements {
        let e = item.as_expression()?.without_parentheses();
        let text = if mapped {
            literal(e)?
        } else {
            let Expression::ObjectExpression(record) = e else {
                return None;
            };
            literal(fields(record)?.get("value")?)?
        };
        if values.contains(&text) {
            return None;
        }
        values.push(text);
    }
    Some((values, range(items.span)))
}
