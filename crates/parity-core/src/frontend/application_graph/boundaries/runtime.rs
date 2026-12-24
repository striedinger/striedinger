use super::{BTreeMap, Dependency, Serialize};
use crate::{
    frontend::{
        emitted_jsx::{fields, read},
        parse_module,
    },
    sha256,
};
use oxc_allocator::Allocator;
use oxc_ast::ast::{AssignmentTarget, BindingPattern, Expression, Function, Statement};
use oxc_semantic::{Semantic, SemanticBuilder};
use oxc_span::SourceType;

#[derive(Default, Clone, Copy)]
pub struct ApplicationRuntime<'a> {
    pub dependencies: &'a [Dependency],
    pub react: Option<&'a ReactRuntime>,
}

#[derive(Clone, Serialize)]
pub struct ReactRuntime {
    distribution: &'static str,
    manifest_sha256: String,
    client: Entry,
    server: Entry,
}

#[derive(Clone, Serialize)]
struct Entry {
    wrapper_sha256: String,
    sha256: String,
    registrations: BTreeMap<String, Registration>,
}

#[derive(Clone, Serialize)]
struct Registration {
    span: [u32; 2],
    result: &'static str,
}

const REACT: &str = "react@19.3.1";
const NEXT: &str = "next@16.5.0/dist/compiled/react";
const WRAPPERS: [&str; 2] = [
    "60caffdecbdc5db3bc4ec4e83df9488345ccb271d07533b9210bf5750918d97e",
    "ced6f228807a193b8a0ec436304b96ca44492bae8899c3e84c2a88162843dc14",
];

impl ReactRuntime {
    pub const FILES: [&'static str; 5] = [
        "package.json",
        "index.js",
        "react.react-server.js",
        "cjs/react.production.js",
        "cjs/react.react-server.production.js",
    ];

    #[doc = "# Errors\nRequires the exact manifest, conditional wrappers and both production implementations from an audited distribution, in the order of `Self::FILES`."]
    pub fn inspect(files: [&str; 5]) -> Result<Self, String> {
        if files.iter().any(|s| s.len() > 65536) {
            return Err("runtime snapshot exceeds budget".into());
        }
        let [manifest_sha256, client, server, default_body, server_body] =
            files.map(|s| sha256(s.as_bytes()));
        let (distribution, expected) = match manifest_sha256.as_str() {
            "9cc9c3de5441a2eea7f41f52f3f2a15a4fc51f90c0b72741f0d7638643a85e67" => (
                REACT,
                [
                    "0b5529981841afa1b58c76ba85c29bb681ff5f07cd8cde6a10b967d3915b8e1c",
                    "01a14c8b8a0b54f403a21d9a504631160e92a41743301a87f8c7e4506adef441",
                ],
            ),
            "fb4380ed22c1097c949a85521bd0a79f93605f7f8f8e21536d842694c5116eb8" => (
                NEXT,
                [
                    "3b46aae80f49c4920860caacb1852a7fad0182e2c63ae84b0c70a6863b8252a6",
                    "81e7766f5363f6af100a6026b768e8d2fb58e5d4a182e75cc560e6d17f32b0eb",
                ],
            ),
            _ => return Err("unsupported React runtime manifest".into()),
        };
        if [client.as_str(), server.as_str()] != WRAPPERS
            || [default_body.as_str(), server_body.as_str()] != expected
        {
            return Err("unrecognized or mixed production React entries".into());
        }
        Ok(Self {
            distribution,
            manifest_sha256,
            client: Entry {
                wrapper_sha256: client,
                sha256: default_body,
                registrations: inspect_body(files[3])?,
            },
            server: Entry {
                wrapper_sha256: server,
                sha256: server_body,
                registrations: inspect_body(files[4])?,
            },
        })
    }

    pub(super) fn needs_next(&self) -> bool {
        self.distribution == NEXT
    }

    pub(super) fn condition(&self, name: &str, client: bool) -> Option<&'static str> {
        let entry = self.client.registrations.get(name)?;
        if self
            .server
            .registrations
            .get(name)
            .is_some_and(|s| s.result == entry.result)
        {
            Some("both")
        } else {
            client.then_some("client")
        }
    }
}

fn inspect_body(source: &str) -> Result<BTreeMap<String, Registration>, String> {
    let allocator = Allocator::default();
    let parsed = parse_module(&allocator, source, SourceType::cjs());
    if parsed.fatal_error || !parsed.diagnostics.is_empty() {
        return Err("invalid runtime source".into());
    }
    let checked = SemanticBuilder::new_compiler()
        .with_build_nodes(true)
        .build(&parsed.program);
    if !checked.diagnostics.is_empty() {
        return Err("invalid runtime bindings".into());
    }
    let mut out = BTreeMap::new();
    for stmt in &parsed.program.body {
        let Statement::ExpressionStatement(e) = stmt else {
            continue;
        };
        let Expression::AssignmentExpression(a) = &e.expression else {
            continue;
        };
        let AssignmentTarget::StaticMemberExpression(m) = &a.left else {
            continue;
        };
        if a.operator.as_str() != "="
            || !matches!(&m.object, Expression::Identifier(id) if id.name=="exports")
        {
            continue;
        }
        let name = m.property.name.as_str();
        if !matches!(name, "cache" | "createContext" | "memo" | "forwardRef") {
            continue;
        }
        let Expression::FunctionExpression(f) = &a.right else {
            return Err("non-function registration".into());
        };
        let result = summary(&checked.semantic, f).ok_or("unsupported eager React registration")?;
        if out
            .insert(
                name.to_owned(),
                Registration {
                    span: [f.span.start, f.span.end],
                    result,
                },
            )
            .is_some()
        {
            return Err("duplicate runtime registration".into());
        }
    }
    if !out.contains_key("cache") {
        return Err("missing cache registration".into());
    }
    Ok(out)
}

fn summary(sem: &Semantic<'_>, f: &Function<'_>) -> Option<&'static str> {
    if f.r#async
        || f.generator
        || f.params.rest.is_some()
        || f.params.items.is_empty()
        || f.params.items.iter().any(|p| {
            p.initializer.is_some() || !matches!(p.pattern, BindingPattern::BindingIdentifier(_))
        })
    {
        return None;
    }
    let (last, head) = f.body.as_ref()?.statements.split_last()?;
    let Statement::ReturnStatement(ret) = last else {
        return None;
    };
    let result = ret.argument.as_ref()?;
    if head.is_empty() {
        return match result {
            Expression::FunctionExpression(_) | Expression::ArrowFunctionExpression(_) => {
                Some("closure")
            }
            Expression::ObjectExpression(_) if passive(sem, result, 0) => Some("record"),
            _ => None,
        };
    }
    let [param] = f.params.items.as_slice() else {
        return None;
    };
    let BindingPattern::BindingIdentifier(id) = &param.pattern else {
        return None;
    };
    let slot = id.span.start;
    for (i, stmt) in head.iter().enumerate() {
        let Statement::ExpressionStatement(e) = stmt else {
            return None;
        };
        let Expression::AssignmentExpression(a) = &e.expression else {
            return None;
        };
        if a.operator.as_str() != "=" || !passive(sem, &a.right, 0) {
            return None;
        }
        match &a.left {
            AssignmentTarget::AssignmentTargetIdentifier(target)
                if i == 0 && matches!(a.right, Expression::ObjectExpression(_)) =>
            {
                if sem
                    .scoping()
                    .get_reference(target.reference_id.get()?)
                    .symbol_id()?
                    != id.symbol_id.get()?
                {
                    return None;
                }
            }
            AssignmentTarget::StaticMemberExpression(m)
                if i > 0
                    && read(sem.scoping(), &m.object) == Some(slot)
                    && m.property.name != "__proto__" => {}
            _ => return None,
        }
    }
    (read(sem.scoping(), result) == Some(slot)).then_some("fresh_links")
}

fn passive(sem: &Semantic<'_>, value: &Expression<'_>, depth: u8) -> bool {
    if depth >= 12 {
        return false;
    }
    let child = |e| passive(sem, e, depth + 1);
    match value.without_parentheses() {
        Expression::Identifier(_) => read(sem.scoping(), value).is_some(),
        Expression::NumericLiteral(_)
        | Expression::NullLiteral(_)
        | Expression::StringLiteral(_)
        | Expression::BooleanLiteral(_) => true,
        Expression::ObjectExpression(o) => {
            fields(o).is_some_and(|m| m.len() == o.properties.len() && m.values().all(|v| child(v)))
        }
        Expression::UnaryExpression(u) => u.operator.as_str() == "void" && child(&u.argument),
        Expression::BinaryExpression(b) => {
            b.operator.as_str() == "===" && child(&b.left) && child(&b.right)
        }
        Expression::ConditionalExpression(c) => {
            child(&c.test) && child(&c.consequent) && child(&c.alternate)
        }
        _ => false,
    }
}

#[cfg(test)]
mod tests {
    use super::inspect_body;
    #[test]
    fn distinguish_construction_from_invocation() {
        for body in [
            "f();return ()=>f()",
            "return f.call(null)",
            "return f.value",
            "return {payload:f()}",
            "f.x=1;return f",
            "f={};f.__proto__=f;return f",
            "throw 0",
        ] {
            assert!(inspect_body(&format!("exports.cache=function(f){{{body}}}")).is_err());
        }
        for bad in [
            "async function(f){return ()=>f()}",
            "function(f=bad()){return ()=>f()}",
            "function* (f){return f}",
            "function({x}){return ()=>x}",
        ] {
            assert!(inspect_body(&format!("exports.cache={bad}")).is_err());
        }
        let good = inspect_body("exports.cache=function(f){return ()=>f()}").unwrap();
        assert_eq!(good["cache"].result, "closure");
    }
}
