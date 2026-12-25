use super::super::Edge;
use crate::frontend::emitted_jsx::{fields, read, stable};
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
    pub policy: super::ApplicationPolicy,
    pub react: bool,
    pub react_peer: bool,
    pub react_events: bool,
    pub standard_globals: bool,
    pub browser_globals: bool,
    pub closed_jsx: bool,
    pub standard_collections: bool,
    pub next: bool,
    pub node_builtins: bool,
    pub react_dom: bool,
}

impl Profile {
    pub fn workspace(self, peer: bool) -> Self {
        Self {
            react: false,
            react_peer: self.react && peer && self.policy.startup != super::StartupPolicy::Closed,
            react_events: false,
            next: false,
            react_dom: false,
            ..self
        }
    }
    pub fn new(text: &str) -> Result<Self, String> {
        let package: Value = serde_json::from_str(text).map_err(|e| e.to_string())?;
        let deps = &package["dependencies"];
        let react = deps["react"] == "19.3.1" && package["name"] != "react";
        Ok(Self {
            policy: super::ApplicationPolicy::default(),
            react,
            react_peer: false,
            react_events: false,
            standard_globals: false,
            browser_globals: false,
            closed_jsx: false,
            standard_collections: false,
            react_dom: react && deps["react-dom"] == "19.3.1" && package["name"] != "react-dom",
            node_builtins: false,
            next: react && deps["next"] == "16.5.0" && package["name"] != "next",
        })
    }

    pub fn initialized(self, module: &super::Module, edge: &Edge) -> bool {
        self.policy.startup != super::StartupPolicy::Closed
            && !edge.names.is_empty()
            && (self.external(module, edge).is_some()
                || self.react_peer
                    && edge.target.is_none()
                    && edge.kind == "import"
                    && edge.specifier == "react"
                    && edge.names.iter().all(|s| react_export(s)))
    }

    pub fn external(self, module: &super::Module, edge: &Edge) -> Option<&'static str> {
        if edge.target.is_none()
            && edge.specifier == "react/jsx-runtime"
            && edge.kind == "import"
            && module.inventory.jsx_factories > 0
            && !module.barriers.contains("noncanonical_jsx_runtime")
            && edge
                .names
                .iter()
                .all(|s| matches!(s.as_str(), "jsx" | "jsxs" | "Fragment"))
        {
            return Some("direct_jsx_runtime_bindings");
        }
        self.interface(edge)
    }

    fn interface(self, edge: &Edge) -> Option<&'static str> {
        if edge.kind != "import" || edge.target.is_some() || edge.names.is_empty() {
            return None;
        }
        if self.node_builtins && edge.names.iter().all(|n| node_export(&edge.specifier, n)) {
            return Some("node_builtin_export");
        }
        match edge.specifier.as_str() {
            "react" if self.react && edge.names.iter().all(|s| react_export(s)) => {
                Some("react_client_exports")
            }
            "react-dom"
                if self.react_dom
                    && edge.names.iter().all(|s| {
                        matches!(
                            s.as_str(),
                            "createPortal"
                                | "flushSync"
                                | "useFormStatus"
                                | "requestFormReset"
                                | "version"
                        )
                    }) =>
            {
                Some("react_dom_client_exports")
            }
            "next/navigation"
                if self.next
                    && edge.names.iter().all(|s| {
                        matches!(
                            s.as_str(),
                            "useParams"
                                | "usePathname"
                                | "useRouter"
                                | "useSearchParams"
                                | "useSelectedLayoutSegment"
                                | "useSelectedLayoutSegments"
                                | "notFound"
                                | "redirect"
                                | "permanentRedirect"
                        )
                    }) =>
            {
                Some("next_navigation_exports")
            }
            "next/link" | "next/form" | "next/image" if self.next && edge.names == ["default"] => {
                Some("next_component_export")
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

pub(super) enum Request {
    Import(String),
    Helper(u32),
}
pub(super) struct Loader {
    pub from: Request,
    pub name: String,
}

pub(super) fn request(e: &Expression<'_>) -> Option<String> {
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

fn selection(sem: &Semantic<'_>, body: &FunctionBody<'_>, next: bool) -> Option<Loader> {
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
    let result = ret.argument.as_ref()?.without_parentheses();
    let selected = if next {
        result
    } else {
        let Expression::ObjectExpression(obj) = result else {
            return None;
        };
        if obj.properties.len() != 1 {
            return None;
        }
        *fields(obj)?.get("default")?
    };
    let Expression::StaticMemberExpression(member) = selected.without_parentheses() else {
        return None;
    };
    let scope = sem.scoping();
    if declaration.kind != VariableDeclarationKind::Const
        || member.optional
        || read(scope, &member.object)? != stable(scope, id)?
    {
        return None;
    }
    let from = match awaited.argument.without_parentheses() {
        Expression::CallExpression(c) if !c.optional && c.arguments.is_empty() => {
            Request::Helper(read(scope, &c.callee)?)
        }
        e => Request::Import(request(e)?),
    };
    Some(Loader {
        from,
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
            from: Request::Import(request(expr)?),
            name: "default".into(),
        });
    }
    if asynchronous {
        selection(sem, body?, next)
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

pub(super) fn overlaps(k: &str) -> bool {
    [
        "react",
        "react-dom",
        "next/dynamic",
        "next/navigation",
        "next/link",
        "next/form",
        "next/image",
    ]
    .iter()
    .any(|s| s.starts_with(k))
}

fn node_export(spec: &str, name: &str) -> bool {
    match spec {
        "node:path" => matches!(
            name,
            "basename"
                | "dirname"
                | "extname"
                | "join"
                | "resolve"
                | "relative"
                | "normalize"
                | "parse"
                | "format"
                | "isAbsolute"
                | "sep"
                | "delimiter"
        ),
        "node:url" => matches!(
            name,
            "URL"
                | "URLSearchParams"
                | "fileURLToPath"
                | "pathToFileURL"
                | "domainToASCII"
                | "domainToUnicode"
        ),
        "node:net" => matches!(
            name,
            "BlockList" | "isIPv4" | "isIPv6" | "isIP" | "createConnection" | "createServer"
        ),
        "node:http" | "node:https" => matches!(
            name,
            "createServer" | "request" | "get" | "Agent" | "Server"
        ),
        "node:dns/promises" => matches!(name, "lookup" | "resolve" | "reverse"),
        "node:string_decoder" => name == "StringDecoder",
        "node:crypto" => matches!(
            name,
            "randomBytes" | "createHash" | "randomUUID" | "randomInt" | "timingSafeEqual"
        ),
        "node:child_process" => matches!(name, "execFileSync" | "spawnSync" | "execFile" | "spawn"),
        "node:os" => matches!(name, "tmpdir" | "homedir" | "platform" | "arch" | "cpus"),
        "node:module" => matches!(
            name,
            "createRequire" | "stripTypeScriptTypes" | "isBuiltin" | "builtinModules"
        ),
        "node:fs" => matches!(
            name,
            "mkdirSync"
                | "readFileSync"
                | "writeFileSync"
                | "appendFileSync"
                | "mkdtempSync"
                | "renameSync"
                | "rmSync"
                | "existsSync"
                | "statSync"
                | "readdirSync"
                | "copyFileSync"
                | "cpSync"
        ),
        "node:fs/promises" => matches!(
            name,
            "copyFile"
                | "readFile"
                | "cp"
                | "mkdir"
                | "writeFile"
                | "rm"
                | "readdir"
                | "stat"
                | "rename"
                | "mkdtemp"
                | "appendFile"
        ),
        _ => false,
    }
}
