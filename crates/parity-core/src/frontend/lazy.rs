use super::emitted_jsx::{constant, fields, imported, inspect, read, stable};
use super::{
    continuations::{exported_request, range},
    project::{self, ProjectFile},
};
use crate::sha256;
use oxc_ast::ast::{
    BindingPattern, Declaration, Expression, Function, Program, Statement, VariableDeclarationKind,
};
use oxc_semantic::Semantic;
use serde::Serialize;
use std::collections::BTreeMap;

#[derive(Serialize, PartialEq, Eq)]
#[serde(rename_all = "snake_case")]
enum Kind {
    Then,
    Await,
}

#[derive(Serialize)]
struct LazySite {
    kind: Kind,
    binding: String,
    import: Request,
    key: String,
    callback: [u32; 2],
    selection: [u32; 2],
}

fn body<'a>(f: &'a Function<'a>, arity: usize) -> Option<&'a [Statement<'a>]> {
    let b = f.body.as_ref()?;
    (!f.generator
        && f.params.rest.is_none()
        && f.params.items.len() == arity
        && b.directives.is_empty())
    .then_some(b.statements.as_slice())
}

fn returned<'a>(stmt: &'a Statement<'a>) -> Option<&'a Expression<'a>> {
    let Statement::ReturnStatement(r) = stmt else {
        return None;
    };
    Some(r.argument.as_ref()?.without_parentheses())
}

type Files<'a> = BTreeMap<String, ProjectFile<'a>>;

#[derive(Serialize)]
struct Request {
    owner: String,
    specifier: String,
    target: String,
    owner_sha256: String,
    target_sha256: String,
    declaration: [u32; 2],
}

struct Module<'a, 'b> {
    path: &'a str,
    files: &'a Files<'b>,
}

impl Module<'_, '_> {
    fn resolve(&self, owner: &str, spec: &str, declaration: [u32; 2]) -> Option<Request> {
        if spec.len() > 256 || owner.len() > 512 {
            return None;
        }
        let target = project::resolve(self.files, &BTreeMap::new(), owner, spec, false).ok()?;
        if target == owner || target.len() > 512 {
            return None;
        }
        Some(Request {
            owner: owner.to_owned(),
            specifier: spec.to_owned(),
            owner_sha256: sha256(self.files.get(owner)?.text?.as_bytes()),
            target_sha256: sha256(self.files.get(&target)?.text?.as_bytes()),
            target,
            declaration,
        })
    }

    fn request<'a>(
        &self,
        program: &'a Program<'a>,
        sem: &Semantic<'_>,
        value: &'a Expression<'a>,
    ) -> Option<Request> {
        let mut value = value.without_parentheses();
        if let Expression::CallExpression(call) = value {
            if call.optional || !call.arguments.is_empty() {
                return None;
            }
            if let Some((from, name)) = imported(sem, &call.callee) {
                let path =
                    project::resolve(self.files, &BTreeMap::new(), self.path, from, false).ok()?;
                if path == self.path {
                    return None;
                }
                let text = self.files.get(&path)?.text?;
                let (span, spec) = exported_request(text, name)?;
                return self.resolve(&path, &spec, span);
            }
            let scope = sem.scoping();
            let slot = read(scope, &call.callee)?;
            let helper = program.body.iter().find_map(|stmt| {
                let Statement::FunctionDeclaration(f) = stmt else {
                    return None;
                };
                (stable(scope, f.id.as_ref()?)? == slot).then_some(f)
            })?;
            let [ret] = body(helper, 0)? else { return None };
            if helper.r#async {
                return None;
            }
            value = returned(ret)?;
        }
        let Expression::ImportExpression(call) = value else {
            return None;
        };
        let Expression::StringLiteral(literal) = &call.source else {
            return None;
        };
        if call.phase.is_some() || call.options.is_some() {
            return None;
        }
        self.resolve(self.path, literal.value.as_str()?, range(call.span))
    }
}

struct Load<'a> {
    source: &'a Expression<'a>,
    binding: &'a BindingPattern<'a>,
    result: &'a Expression<'a>,
    kind: Kind,
}

fn loader<'a>(f: &'a Function<'a>) -> Option<Load<'a>> {
    match body(f, 0)? {
        [first, last] if f.r#async => {
            let local = constant(first)?;
            let Expression::AwaitExpression(wait) = local.init.as_ref()?.without_parentheses()
            else {
                return None;
            };
            Some(Load {
                source: &wait.argument,
                binding: &local.id,
                result: returned(last)?,
                kind: Kind::Await,
            })
        }
        [stmt] if !f.r#async => {
            let Expression::CallExpression(call) = returned(stmt)? else {
                return None;
            };
            let Expression::StaticMemberExpression(member) = &call.callee else {
                return None;
            };
            if call.optional || member.optional || member.property.name != "then" {
                return None;
            }
            let [arg] = call.arguments.as_slice() else {
                return None;
            };
            let Expression::FunctionExpression(callback) = arg.as_expression()? else {
                return None;
            };
            let [last] = body(callback, 1)? else {
                return None;
            };
            let parameter = &callback.params.items[0];
            if callback.r#async || parameter.initializer.is_some() {
                return None;
            }
            Some(Load {
                source: &member.object,
                binding: &parameter.pattern,
                result: returned(last)?,
                kind: Kind::Then,
            })
        }
        _ => None,
    }
}

fn site<'a>(
    module: &Module<'_, '_>,
    program: &'a Program<'a>,
    sem: &'a Semantic<'a>,
    stmt: &'a Statement<'a>,
) -> Option<LazySite> {
    let decl = match stmt {
        Statement::VariableDeclaration(d) => d,
        Statement::ExportDeclaration(e) => {
            let Declaration::VariableDeclaration(d) = &e.declaration else {
                return None;
            };
            d
        }
        _ => return None,
    };
    let [local] = decl.declarations.as_slice() else {
        return None;
    };
    let BindingPattern::BindingIdentifier(name) = &local.id else {
        return None;
    };
    let Expression::CallExpression(call) = local.init.as_ref()? else {
        return None;
    };
    if decl.kind != VariableDeclarationKind::Const
        || name.name.len() > 256
        || call.optional
        || imported(sem, &call.callee)? != ("react", "lazy")
    {
        return None;
    }
    stable(sem.scoping(), name)?;
    let [arg] = call.arguments.as_slice() else {
        return None;
    };
    let Expression::FunctionExpression(callback) = arg.as_expression()? else {
        return None;
    };
    let load = loader(callback)?;

    let BindingPattern::BindingIdentifier(value) = load.binding else {
        return None;
    };
    let Expression::ObjectExpression(obj) = load.result else {
        return None;
    };
    if obj.properties.len() != 1 {
        return None;
    }
    let Expression::StaticMemberExpression(member) =
        fields(obj)?.get("default")?.without_parentheses()
    else {
        return None;
    };
    if member.optional
        || member.property.name.len() > 256
        || read(sem.scoping(), &member.object)? != stable(sem.scoping(), value)?
    {
        return None;
    }
    let import = module.request(program, sem, load.source)?;
    Some(LazySite {
        kind: load.kind,
        binding: name.name.to_string(),
        key: member.property.name.to_string(),
        callback: [callback.span.start, callback.span.end],
        import,
        selection: [member.span.start, member.span.end],
    })
}

fn sites(module: &Module<'_, '_>, source: &str) -> Option<BTreeMap<String, LazySite>> {
    inspect(source, |program, sem| {
        if program.body.len() > 128 {
            return None;
        }
        let mut out = BTreeMap::new();
        for stmt in &program.body {
            if let Some(item) = site(module, program, sem, stmt)
                && (out.len() >= 8 || out.insert(item.binding.clone(), item).is_some())
            {
                return None;
            }
        }
        Some(out)
    })
    .ok()?
}

#[derive(Serialize)]
struct Pair {
    path: String,
    emitted_sha256: [String; 2],
    sites: [LazySite; 2],
}

#[derive(Serialize, Default)]
pub struct LazyChecks {
    scanned: usize,
    truncated: bool,
    matches: Vec<Pair>,
}

fn pair(files: [&Files<'_>; 2], path: &str, texts: [&str; 2], out: &mut LazyChecks) -> Option<()> {
    let [Some(left), Some(mut right)] = [0, 1].map(|i| {
        sites(
            &Module {
                path,
                files: files[i],
            },
            texts[i],
        )
    }) else {
        return None;
    };
    for (key, before) in left {
        let Some(after) = right.remove(&key) else {
            continue;
        };
        if before.kind == after.kind
            || before.key != after.key
            || before.import.owner != after.import.owner
            || before.import.specifier != after.import.specifier
            || before.import.target != after.import.target
        {
            continue;
        }
        if out.matches.len() >= 32 {
            return None;
        }
        out.matches.push(Pair {
            path: path.to_owned(),
            emitted_sha256: texts.map(|s| sha256(s.as_bytes())),
            sites: [before, after],
        });
    }
    Some(())
}

#[must_use]
pub fn lazy_checks(files: [&Files<'_>; 2]) -> Option<LazyChecks> {
    let mut out = LazyChecks::default();
    for (path, a) in files[0] {
        let (Some(left), Some(right)) = (a.text, files[1].get(path).and_then(|b| b.text)) else {
            continue;
        };
        if left == right
            || !matches!(path.rsplit_once('.'), Some((_, "js" | "mjs")))
            || ![left, right]
                .iter()
                .all(|s| s.contains("lazy") && s.contains("react") && s.contains("default:"))
        {
            continue;
        }
        if out.scanned >= 64 {
            out.truncated = true;
            break;
        }
        out.scanned += 1;
        if pair(files, path, [left, right], &mut out).is_none() {
            out.truncated = true;
            break;
        }
    }
    (out.truncated || !out.matches.is_empty()).then_some(out)
}
