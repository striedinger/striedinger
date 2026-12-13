use super::{Bytes, Expr, ListCheck, Outcome, is_map, range};
use crate::frontend::{
    emitted_jsx::{imported, stable},
    modules, parse_bounded,
    project::{self, ProjectFile},
};
use oxc_ast::{
    AstKind,
    ast::{
        ArrayExpressionElement, BindingPattern, CallExpression, Declaration, Expression, Statement,
        VariableDeclarationKind,
    },
};
use oxc_semantic::Semantic;
use oxc_span::{GetSpan, SourceType};
use serde::Serialize;
use std::collections::BTreeMap;

type Files<'a> = BTreeMap<String, ProjectFile<'a>>;

#[derive(Serialize)]
pub(super) struct Literal {
    span: Bytes,
    length: usize,
    holes: Vec<usize>,
}

impl Literal {
    fn read(expr: Expr<'_>) -> Option<Self> {
        let Expression::ArrayExpression(array) = expr.without_parentheses() else {
            return None;
        };
        let length = array.elements.len();
        if length > 256 {
            return None;
        }
        let mut holes = Vec::new();
        for (i, item) in array.elements.iter().enumerate() {
            match item {
                ArrayExpressionElement::SpreadElement(_) => return None,
                ArrayExpressionElement::Elision(_) => holes.push(i),
                _ => (),
            }
        }
        Some(Self {
            span: range(array.span),
            length,
            holes,
        })
    }

    fn visits(&self) -> usize {
        self.length - self.holes.len()
    }
}

#[derive(Serialize)]
pub(super) struct Use {
    call: Bytes,
    callback: Bytes,
    parameters: usize,
}

fn checked_use(call: &CallExpression<'_>, semantic: &Semantic<'_>) -> Option<Use> {
    let [argument] = call.arguments.as_slice() else {
        return None;
    };
    if call.optional || !is_map(call) {
        return None;
    }
    let callback = argument.as_expression()?.without_parentheses();
    let params = match callback {
        Expression::FunctionExpression(f) if !f.r#async && !f.generator => &f.params,
        Expression::ArrowFunctionExpression(f) if !f.r#async => &f.params,
        _ => return None,
    };
    if params.items.len() > 2
        || params.rest.is_some()
        || params.items.iter().any(|p| {
            p.initializer.is_some() || !matches!(p.pattern, BindingPattern::BindingIdentifier(_))
        })
    {
        return None;
    }
    if semantic.nodes().iter().any(|node| {
        matches!(node.kind(), AstKind::IdentifierReference(id)
        if id.name=="arguments" && callback.span().contains_inclusive(id.span))
    }) {
        return None;
    }
    Some(Use {
        call: range(call.span),
        callback: range(callback.span()),
        parameters: params.items.len(),
    })
}

#[derive(Serialize)]
pub(super) struct Private {
    binding: Bytes,
    initializer: Literal,
    uses: Vec<Use>,
}

fn private(semantic: &Semantic<'_>, receiver: Expr<'_>, target: Bytes) -> Option<Private> {
    let Expression::Identifier(id) = receiver else {
        return None;
    };
    let scope = semantic.scoping();
    let symbol = scope.get_reference(id.reference_id.get()?).symbol_id()?;
    let AstKind::VariableDeclarator(decl) = semantic.symbol_declaration(symbol).kind() else {
        return None;
    };
    let BindingPattern::BindingIdentifier(binding) = &decl.id else {
        return None;
    };
    if binding.symbol_id.get() != Some(symbol) || stable(scope, binding)? != binding.span.start {
        return None;
    }
    let nodes = semantic.nodes();
    let AstKind::VariableDeclaration(vars) = nodes.parent_kind(decl.node_id.get()) else {
        return None;
    };
    let AstKind::Program(program) = nodes.parent_kind(vars.node_id.get()) else {
        return None;
    };
    if vars.kind != VariableDeclarationKind::Const {
        return None;
    }
    for statement in &program.body {
        if let Statement::ExportNamedDeclaration(export) = statement {
            for spec in &export.specifiers {
                if modules::identifier(&spec.local).ok()? == binding.name.as_str() {
                    return None;
                }
            }
        }
    }
    let initializer = Literal::read(decl.init.as_ref()?)?;
    let mut uses = Vec::new();
    for r in scope.get_resolved_references(symbol) {
        if uses.len() >= 16 {
            return None;
        }
        let AstKind::StaticMemberExpression(member) = nodes.parent_kind(r.node_id()) else {
            return None;
        };
        if member.optional || member.object.span() != nodes.kind(r.node_id()).span() {
            return None;
        }
        let AstKind::CallExpression(call) = nodes.parent_kind(member.node_id.get()) else {
            return None;
        };
        if call.callee.span() != member.span {
            return None;
        }
        uses.push(checked_use(call, semantic)?);
    }
    uses.sort_unstable_by_key(|u| u.call);
    uses.iter().any(|u| u.call == target).then_some(Private {
        binding: range(binding.span),
        initializer,
        uses,
    })
}

#[derive(Serialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub(super) enum Origin {
    Literal {
        initializer: Literal,
        invocation: Use,
    },
    Private(Private),
    Imported {
        specifier: String,
        export: String,
        caller_sha256: String,
    },
    Unresolved,
}

impl Origin {
    pub(super) fn read(expr: Expr<'_>, semantic: &Semantic<'_>) -> Self {
        let Expression::CallExpression(call) = expr else {
            return Self::Unresolved;
        };
        let Expression::StaticMemberExpression(member) = &call.callee else {
            return Self::Unresolved;
        };
        let receiver = member.object.without_parentheses();
        if let Some((specifier, export)) = imported(semantic, receiver) {
            if specifier.len() > 1024 || export.len() > 256 {
                return Self::Unresolved;
            }
            return Self::Imported {
                specifier: specifier.into(),
                export: export.into(),
                caller_sha256: crate::sha256(semantic.source_text().as_bytes()),
            };
        }
        if let Some(initializer) = Literal::read(receiver)
            && let Some(invocation) = checked_use(call, semantic)
        {
            return Self::Literal {
                initializer,
                invocation,
            };
        }
        private(semantic, receiver, range(call.span)).map_or(Self::Unresolved, Self::Private)
    }

    fn visits(&self) -> Option<usize> {
        match self {
            Self::Literal { initializer, .. } => Some(initializer.visits()),
            Self::Private(p) => Some(p.initializer.visits()),
            _ => None,
        }
    }

    fn provider(&self, path: &str, files: &Files<'_>) -> Option<Provider> {
        let Self::Imported {
            specifier,
            export,
            caller_sha256,
        } = self
        else {
            return None;
        };
        if crate::sha256(files.get(path)?.text?.as_bytes()) != *caller_sha256 {
            return None;
        }
        let target = project::resolve(files, &BTreeMap::new(), path, specifier, false).ok()?;
        let source = files.get(&target)?.text?;
        let initializer = parse_bounded(
            [source],
            SourceType::mjs(),
            false,
            8192,
            true,
            |[(program, _)]| {
                for stmt in &program.body {
                    let Statement::ExportDeclaration(d) = stmt else {
                        continue;
                    };
                    let Declaration::VariableDeclaration(vars) = &d.declaration else {
                        continue;
                    };
                    if vars.kind != VariableDeclarationKind::Const {
                        continue;
                    }
                    for decl in &vars.declarations {
                        if let BindingPattern::BindingIdentifier(id) = &decl.id
                            && id.name.as_str() == export
                        {
                            return Ok(decl.init.as_ref().and_then(Literal::read));
                        }
                    }
                }
                Ok(None)
            },
        )
        .ok()??;
        Some(Provider {
            path: target,
            emitted_sha256: crate::sha256(source.as_bytes()),
            initializer,
        })
    }
}

#[derive(Serialize)]
struct Provider {
    path: String,
    emitted_sha256: String,
    initializer: Literal,
}

#[derive(Serialize)]
struct Counts {
    role: &'static str,
    matches: [usize; 2],
}

#[derive(Serialize)]
struct Observation {
    visits: [usize; 2],
    counts: Vec<Counts>,
    equal: bool,
}

#[derive(Serialize)]
pub struct VisitCheck<'a> {
    origins: [&'a Origin; 2],
    providers: [Option<Provider>; 2],
    observation: Option<Observation>,
}

impl ListCheck {
    #[must_use]
    pub fn visit_check(&self, path: &str, files: &[Files<'_>; 2]) -> Option<VisitCheck<'_>> {
        let Outcome::Checked(check) = &self.0 else {
            return None;
        };
        let origins = check.sides.each_ref().map(|side| &side.origin);
        let providers = std::array::from_fn(|i| origins[i].provider(path, &files[i]));
        let observation = if let [Some(a), Some(b)] = origins.map(Origin::visits) {
            let visits = [a, b];
            let counts = check
                .counts
                .iter()
                .map(|c| Counts {
                    role: c.role,
                    matches: std::array::from_fn(|i| c.fixed[i] + visits[i] * c.per_visit[i]),
                })
                .collect::<Vec<_>>();
            let equal = counts.iter().all(|c| c.matches[0] == c.matches[1]);
            Some(Observation {
                visits,
                counts,
                equal,
            })
        } else {
            None
        };
        Some(VisitCheck {
            origins,
            providers,
            observation,
        })
    }
}

impl Origin {
    pub(super) fn private_keys(
        &self,
        call: &CallExpression<'_>,
        sem: &Semantic<'_>,
    ) -> Option<(Bytes, Vec<u32>)> {
        let Self::Private(p) = self else { return None };
        let [usage] = p.uses.as_slice() else {
            return None;
        };
        if usage.call != range(call.span) || !(1..=32).contains(&p.initializer.length) {
            return None;
        }
        let Expression::StaticMemberExpression(m) = &call.callee else {
            return None;
        };
        let Expression::Identifier(id) = m.object.without_parentheses() else {
            return None;
        };
        let symbol = sem
            .scoping()
            .get_reference(id.reference_id.get()?)
            .symbol_id()?;
        let AstKind::VariableDeclarator(decl) = sem.symbol_declaration(symbol).kind() else {
            return None;
        };
        let Expression::ArrayExpression(array) = decl.init.as_ref()?.without_parentheses() else {
            return None;
        };
        let mut values = Vec::new();
        for item in &array.elements {
            let Expression::NumericLiteral(n) = item.as_expression()? else {
                return None;
            };
            let key = n.span.source_text(sem.source_text()).parse::<u32>().ok()?;
            if values.contains(&key) {
                return None;
            }
            values.push(key);
        }
        Some((p.initializer.span, values))
    }
}
