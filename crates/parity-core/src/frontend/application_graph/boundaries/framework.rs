use super::super::Edge;
use crate::frontend::emitted_jsx::{read, stable};
use oxc_ast::{
    AstKind,
    ast::{
        BindingPattern, CallExpression, Expression, FunctionBody, Statement,
        VariableDeclarationKind,
    },
};
use oxc_semantic::Semantic;
use serde_json::Value;

#[derive(Default, Clone, Copy)]
pub(super) struct Profile {
    pub react: bool,
    pub react_events: bool,
    pub next: bool,
}

impl Profile {
    pub fn new(text: &str) -> Result<Self, String> {
        let package: Value = serde_json::from_str(text).map_err(|e| e.to_string())?;
        let deps = &package["dependencies"];
        let react = deps["react"] == "19.3.1" && package["name"] != "react";
        Ok(Self {
            react,
            react_events: false,
            next: react && deps["next"] == "16.5.0" && package["name"] != "next",
        })
    }

    pub fn interface(self, edge: &Edge) -> Option<&'static str> {
        if edge.kind != "import" || edge.target.is_some() || edge.names.is_empty() {
            return None;
        }
        match edge.specifier.as_str() {
            "react" if self.react && edge.names.iter().all(|s| react_export(s)) => {
                Some("react_client_exports")
            }
            "next/dynamic" if self.next && edge.names == ["default"] => Some("next_dynamic_export"),
            _ => None,
        }
    }
}

fn react_export(name: &str) -> bool {
    matches!(
        name,
        "Activity"
            | "Children"
            | "Component"
            | "Fragment"
            | "Profiler"
            | "PureComponent"
            | "StrictMode"
            | "Suspense"
            | "ViewTransition"
            | "addTransitionType"
            | "cache"
            | "cacheSignal"
            | "cloneElement"
            | "createContext"
            | "createElement"
            | "createRef"
            | "forwardRef"
            | "isValidElement"
            | "lazy"
            | "memo"
            | "startTransition"
            | "use"
            | "useActionState"
            | "useCallback"
            | "useContext"
            | "useDebugValue"
            | "useDeferredValue"
            | "useEffect"
            | "useEffectEvent"
            | "useId"
            | "useImperativeHandle"
            | "useInsertionEffect"
            | "useLayoutEffect"
            | "useMemo"
            | "useOptimistic"
            | "useReducer"
            | "useRef"
            | "useState"
            | "useSyncExternalStore"
            | "useTransition"
            | "version"
    )
}

pub(super) struct Loader {
    pub from: String,
    pub name: String,
}

fn request(e: &Expression<'_>) -> Option<String> {
    let Expression::ImportExpression(import) = e.without_parentheses() else {
        return None;
    };
    let Expression::StringLiteral(s) = &import.source else {
        return None;
    };
    (import.phase.is_none() && import.options.is_none())
        .then(|| s.value.as_str().map(str::to_owned))?
}

pub(super) fn returned<'a>(body: &'a FunctionBody<'a>) -> Option<&'a Expression<'a>> {
    let [Statement::ReturnStatement(r)] = body.statements.as_slice() else {
        return None;
    };
    r.argument.as_ref()
}

fn selection(sem: &Semantic<'_>, body: &FunctionBody<'_>) -> Option<Loader> {
    let [
        Statement::VariableDeclaration(declaration),
        Statement::ReturnStatement(ret),
    ] = body.statements.as_slice()
    else {
        return None;
    };
    let [variable] = declaration.declarations.as_slice() else {
        return None;
    };
    let BindingPattern::BindingIdentifier(id) = &variable.id else {
        return None;
    };
    let Expression::AwaitExpression(awaited) = variable.init.as_ref()? else {
        return None;
    };
    let Expression::StaticMemberExpression(member) = ret.argument.as_ref()?.without_parentheses()
    else {
        return None;
    };
    let scope = sem.scoping();
    if declaration.kind != VariableDeclarationKind::Const
        || member.optional
        || read(scope, &member.object)? != stable(scope, id)?
    {
        return None;
    }
    Some(Loader {
        from: request(&awaited.argument)?,
        name: member.property.name.to_string(),
    })
}

pub(super) fn loader(sem: &Semantic<'_>, call: &CallExpression<'_>, next: bool) -> Option<Loader> {
    let [arg] = call.arguments.as_slice() else {
        return None;
    };
    if call.optional {
        return None;
    }
    let (params, asynchronous, body, expression) = match arg.as_expression()?.without_parentheses()
    {
        Expression::ArrowFunctionExpression(a) => (
            &a.params,
            a.r#async,
            a.get_function_body(),
            a.get_expression(),
        ),
        Expression::FunctionExpression(f) if !f.generator => {
            (&f.params, f.r#async, f.body.as_deref(), None)
        }
        _ => return None,
    };
    if !params.items.is_empty() || params.rest.is_some() {
        return None;
    }
    if let Some(expr) = expression.or_else(|| body.and_then(returned)) {
        return Some(Loader {
            from: request(expr)?,
            name: "default".into(),
        });
    }
    if next && asynchronous {
        selection(sem, body?)
    } else {
        None
    }
}

pub(super) fn binding(sem: &Semantic<'_>, call: &CallExpression<'_>) -> Option<u32> {
    let nodes = sem.nodes();
    let AstKind::VariableDeclarator(d) = nodes.parent_kind(call.node_id.get()) else {
        return None;
    };
    let AstKind::VariableDeclaration(v) = nodes.parent_kind(d.node_id.get()) else {
        return None;
    };
    let BindingPattern::BindingIdentifier(id) = &d.id else {
        return None;
    };
    if v.kind != VariableDeclarationKind::Const
        || !matches!(&d.init,Some(Expression::CallExpression(c)) if c.span==call.span)
    {
        return None;
    }
    stable(sem.scoping(), id)
}
