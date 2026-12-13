use super::{Scoping, project::grammar, with_grammar};
use oxc_ast::ast::{
    BindingPattern, Declaration, ExportDefaultDeclarationKind, Expression, Function,
    ImportDeclarationSpecifier as Specifier, ImportOrExportKind, JSXAttributeItem,
    JSXAttributeName, JSXAttributeValue, JSXChild, JSXElement, JSXElementName, Program,
    PropertyKey, Statement,
};
use oxc_span::GetSpan;
use serde::Serialize;
use std::collections::{BTreeMap, BTreeSet};

mod changes;
pub use changes::{
    HelperCall, HelperLibrary, PreservedOperation, PreservedTest, Receiver, Replacement,
    SiteBinding, lower_changes, lower_changes_with_helpers,
};
mod hooks;
mod link;
pub use link::JsxProject;
mod machine;
mod order;
mod symbolic;
pub use symbolic::JsxComparison;

#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(rename_all = "snake_case")]
enum Scalar {
    Prop(String),
    Local(usize),
    State(usize),
    Pending,
    Handler(usize),
    Choice(Box<Self>, Box<Self>, Box<Self>),
    And(Box<Self>, Box<Self>),
    Or(Box<Self>, Box<Self>),
    Coalesce(Box<Self>, Box<Self>),
    Text(String),
    Integer(u32),
    Boolean(bool),
    Null,
    Undefined,
    StringTest { value: Box<Self>, nonempty: bool },
    Not(Box<Self>),
    Equal(Box<Self>, Box<Self>),
}

#[derive(Clone, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "snake_case")]
enum Tag {
    Host(String),
    Fragment,
    Imported { module: String, export: String },
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "snake_case")]
enum Tree {
    Leaf(Scalar),
    Choice(Scalar, Box<Self>, Box<Self>),
    Element {
        tag: Tag,
        attributes: Vec<(String, Scalar)>,
        children: Vec<Self>,
    },
}

#[derive(Debug, Serialize)]
struct Component {
    #[serde(skip)]
    cost: usize,
    locals: Vec<Scalar>,
    initial: Vec<Scalar>,
    events: Vec<Vec<Update>>,
    start_byte: u32,
    end_byte: u32,
    tree: Tree,
}

#[derive(Clone, Debug, Serialize)]
struct Update {
    slot: usize,
    value: Scalar,
}

#[derive(Default)]
struct Bindings {
    values: BTreeMap<String, Scalar>,
    locals: Vec<Scalar>,
    initial: Vec<Scalar>,
    setters: BTreeMap<String, usize>,
    handlers: BTreeMap<String, Vec<Update>>,
    events: Vec<Vec<Update>>,
    pending: Option<String>,
}

enum Mode<'a> {
    Component,
    Selector,
    Site(
        &'a changes::Environment<'a>,
        Option<(oxc_span::Span, Scalar)>,
    ),
}

struct Context<'a> {
    bindings: Bindings,
    scope: &'a Scoping,
    imports: &'a BTreeMap<String, (String, String)>,
    props: BTreeMap<String, String>,
    root: Option<String>,
    nodes: usize,
    elements: usize,
    mode: Mode<'a>,
}

impl Context<'_> {
    fn budget(&mut self, depth: usize) -> Result<(), String> {
        self.nodes += 1;
        if depth > 32 || self.nodes > 256 {
            return Err("JSX depth or node budget exceeded".into());
        }
        Ok(())
    }

    fn identifier(&mut self, id: &oxc_ast::ast::IdentifierReference<'_>) -> Result<Scalar, String> {
        let name = id.name.as_str();
        if !matches!(self.mode, Mode::Component)
            && name == "undefined"
            && id
                .reference_id
                .get()
                .is_some_and(|reference| self.scope.get_reference(reference).symbol_id().is_none())
        {
            return Ok(Scalar::Undefined);
        }
        Ok(if let Mode::Site(available, _) = self.mode {
            let binding = id
                .reference_id
                .get()
                .and_then(|r| self.scope.get_reference(r).symbol_id())
                .ok_or("unresolved JSX site binding")?;
            let span = self.scope.symbol_span(binding);
            if !available
                .get(name)
                .is_some_and(|b| b.start_byte == span.start && b.end_byte == span.end)
            {
                return Err(
                    "expected an initialized parameter or preceding body declaration".into(),
                );
            }
            self.props.insert(name.to_owned(), name.to_owned());
            Scalar::Prop(name.to_owned())
        } else if self.bindings.pending.as_deref() == Some(name) {
            Scalar::Pending
        } else if let Some(value) = self.bindings.values.get(name) {
            value.clone()
        } else {
            Scalar::Prop(
                self.props
                    .get(name)
                    .ok_or("expected initialized JSX binding")?
                    .clone(),
            )
        })
    }

    fn scalar(&mut self, e: &Expression<'_>, depth: usize) -> Result<Scalar, String> {
        self.budget(depth)?;
        if let Mode::Site(_, slot) = &mut self.mode
            && slot.as_ref().is_some_and(|(span, _)| *span == e.span())
            && let Some((_, value)) = slot.take()
        {
            return Ok(value);
        }
        if !matches!(self.mode, Mode::Component)
            && let Some((expression, nonempty, negate)) = changes::string_test(e)
        {
            let test = Scalar::StringTest {
                value: Box::new(self.scalar(expression, depth + 1)?),
                nonempty,
            };
            return Ok(if negate {
                Scalar::Not(Box::new(test))
            } else {
                test
            });
        }
        Ok(match e {
            Expression::ParenthesizedExpression(p) => return self.scalar(&p.expression, depth + 1),
            Expression::Identifier(id) => self.identifier(id)?,
            Expression::ConditionalExpression(c) => Scalar::Choice(
                Box::new(self.scalar(&c.test, depth + 1)?),
                Box::new(self.scalar(&c.consequent, depth + 1)?),
                Box::new(self.scalar(&c.alternate, depth + 1)?),
            ),
            Expression::LogicalExpression(l) => {
                let a = Box::new(self.scalar(&l.left, depth + 1)?);
                let b = Box::new(self.scalar(&l.right, depth + 1)?);
                match l.operator.as_str() {
                    "&&" => Scalar::And(a, b),
                    "||" => Scalar::Or(a, b),
                    "??" => Scalar::Coalesce(a, b),
                    _ => return Err("unsupported logical operator".into()),
                }
            }
            Expression::StaticMemberExpression(m)
                if m.property.name.len() <= 256
                    && !m.optional
                    && matches!(&m.object,Expression::Identifier(id) if self.root.as_deref()==Some(id.name.as_str())) =>
            {
                Scalar::Prop(m.property.name.to_string())
            }
            Expression::NumericLiteral(n) => {
                let value = n
                    .raw
                    .and_then(|raw| raw.parse::<u32>().ok())
                    .filter(|i| f64::from(*i).to_bits() == n.value.to_bits())
                    .ok_or("expected unsigned decimal JSX literal")?;
                Scalar::Integer(value)
            }
            Expression::NullLiteral(_) => Scalar::Null,
            Expression::BooleanLiteral(b) => Scalar::Boolean(b.value),
            Expression::StringLiteral(s) => Scalar::Text(
                s.value
                    .as_str()
                    .ok_or("unpaired surrogate in JSX literal")?
                    .to_owned(),
            ),
            Expression::UnaryExpression(u) if u.operator.as_str() == "!" => {
                Scalar::Not(Box::new(self.scalar(&u.argument, depth + 1)?))
            }
            Expression::BinaryExpression(b) if matches!(b.operator.as_str(), "===" | "!==") => {
                let left = self.scalar(&b.left, depth + 1)?;
                let right = self.scalar(&b.right, depth + 1)?;
                if matches!(self.mode, Mode::Component)
                    && !matches!(
                        right,
                        Scalar::Text(_) | Scalar::Integer(_) | Scalar::Boolean(_) | Scalar::Null
                    )
                {
                    return Err("JSX equality requires a literal RHS".into());
                }
                let equal = Scalar::Equal(Box::new(left), Box::new(right));
                if b.operator.as_str() == "===" {
                    equal
                } else {
                    Scalar::Not(Box::new(equal))
                }
            }
            _ => return Err(format!("unsupported JSX value at {:?}", e.span())),
        })
    }

    fn tree(&mut self, e: &Expression<'_>, depth: usize) -> Result<Tree, String> {
        self.budget(depth)?;
        Ok(match e {
            Expression::ParenthesizedExpression(p) => return self.tree(&p.expression, depth + 1),
            Expression::JSXFragment(f) => self.fragment(&f.children, depth + 1)?,
            Expression::JSXElement(element) => self.element(element, depth + 1)?,
            Expression::ConditionalExpression(c) => Tree::Choice(
                self.scalar(&c.test, depth + 1)?,
                Box::new(self.tree(&c.consequent, depth + 1)?),
                Box::new(self.tree(&c.alternate, depth + 1)?),
            ),
            Expression::LogicalExpression(l) if matches!(l.operator.as_str(), "&&" | "||") => {
                let condition = self.scalar(&l.left, depth + 1)?;
                let left = Box::new(Tree::Leaf(condition.clone()));
                let right = Box::new(self.tree(&l.right, depth + 1)?);
                if l.operator.as_str() == "&&" {
                    Tree::Choice(condition, right, left)
                } else {
                    Tree::Choice(condition, left, right)
                }
            }
            _ => Tree::Leaf(self.scalar(e, depth + 1)?),
        })
    }

    fn tag(&self, name: &JSXElementName<'_>) -> Result<Tag, String> {
        match name {
            JSXElementName::Identifier(id)
                if id.name.len() <= 256
                    && id
                        .name
                        .as_bytes()
                        .first()
                        .is_some_and(u8::is_ascii_lowercase) =>
            {
                Ok(Tag::Host(id.name.to_string()))
            }
            JSXElementName::IdentifierReference(id) => {
                let reference = self
                    .scope
                    .get_reference(id.reference_id.get().ok_or("unresolved JSX reference")?);
                let symbol = self
                    .scope
                    .get_root_binding(id.name)
                    .ok_or("unbound JSX tag")?;
                if reference.symbol_id() != Some(symbol)
                    || !self.scope.symbol_flags(symbol).is_import()
                {
                    return Err("shadowed JSX tag".into());
                }
                let (module, export) = self
                    .imports
                    .get(id.name.as_str())
                    .ok_or("expected direct JSX import")?;
                Ok(Tag::Imported {
                    module: module.clone(),
                    export: export.clone(),
                })
            }
            _ => Err("unsupported JSX tag".into()),
        }
    }

    fn attribute(
        &mut self,
        tag: &Tag,
        key: &str,
        value: Option<&JSXAttributeValue<'_>>,
        depth: usize,
    ) -> Result<Scalar, String> {
        Ok(if key == "onClick" {
            let (Tag::Host(host), Some(JSXAttributeValue::ExpressionContainer(c))) = (tag, value)
            else {
                return Err("expected host click handler".into());
            };
            if host != "button" {
                return Err("only button handlers are supported".into());
            }
            self.event(c.expression.as_expression().ok_or("empty handler")?)?
        } else {
            match value {
                None => Scalar::Boolean(true),
                Some(JSXAttributeValue::StringLiteral(text)) => {
                    let text = text.value.as_str().ok_or("invalid JSX attribute")?;
                    if text.contains(['&', '\r', '\n']) {
                        return Err("JSX entities or multiline attributes unsupported".into());
                    }
                    Scalar::Text(text.to_owned())
                }
                Some(JSXAttributeValue::ExpressionContainer(c)) => self.scalar(
                    c.expression.as_expression().ok_or("empty attribute")?,
                    depth + 1,
                )?,
                _ => return Err("unsupported JSX attribute".into()),
            }
        })
    }

    fn element(&mut self, element: &JSXElement<'_>, depth: usize) -> Result<Tree, String> {
        self.budget(depth)?;
        self.elements += 1;
        let open = &element.opening_element;
        let tag = self.tag(&open.name)?;
        if open.type_arguments.is_some()
            || element.closing_element.as_ref().is_some_and(|close| {
                match (&open.name, &close.name) {
                    (JSXElementName::Identifier(a), JSXElementName::Identifier(b)) => {
                        a.name != b.name
                    }
                    (
                        JSXElementName::IdentifierReference(a),
                        JSXElementName::IdentifierReference(b),
                    ) => a.name != b.name,
                    _ => true,
                }
            })
        {
            return Err("unsupported JSX opening or closing tag".into());
        }
        let mut attributes = Vec::new();
        let mut seen = BTreeSet::new();
        for item in &open.attributes {
            self.budget(depth)?;
            let JSXAttributeItem::Attribute(attr) = item else {
                return Err("JSX spreads unsupported".into());
            };
            let JSXAttributeName::Identifier(id) = &attr.name else {
                return Err("namespaced JSX attribute".into());
            };
            let key = id.name.as_str();
            if key.len() > 256
                || !seen.insert(key)
                || matches!(
                    key,
                    "key"
                        | "ref"
                        | "__proto__"
                        | "__source"
                        | "__self"
                        | "children"
                        | "dangerouslySetInnerHTML"
                )
                || (key != "onClick" && key.to_ascii_lowercase().starts_with("on"))
            {
                return Err(format!("reserved, event or duplicate JSX attribute {key}"));
            }
            let value = self.attribute(&tag, key, attr.value.as_ref(), depth)?;
            attributes.push((key.to_owned(), value));
        }
        Ok(Tree::Element {
            tag,
            attributes,
            children: self.children(&element.children, depth)?,
        })
    }

    fn fragment(&mut self, items: &[JSXChild<'_>], depth: usize) -> Result<Tree, String> {
        self.budget(depth)?;
        self.elements += 1;
        Ok(Tree::Element {
            tag: Tag::Fragment,
            attributes: Vec::new(),
            children: self.children(items, depth)?,
        })
    }

    fn children(&mut self, items: &[JSXChild<'_>], depth: usize) -> Result<Vec<Tree>, String> {
        let mut children = Vec::new();
        for child in items {
            match child {
                JSXChild::Text(t) => {
                    let s = t.value.as_str();
                    if s.contains(['\r', '\n'])
                        && s.bytes().all(|b| matches!(b, b' ' | b'\t' | b'\n' | b'\r'))
                    {
                        continue;
                    }
                    if s.contains(['&', '\n', '\r', '\t']) {
                        return Err("unsupported JSX whitespace or entity".into());
                    }
                    self.budget(depth)?;
                    children.push(Tree::Leaf(Scalar::Text(s.to_owned())));
                }
                JSXChild::Fragment(child) => {
                    children.push(self.fragment(&child.children, depth + 1)?);
                }
                JSXChild::Element(child) => children.push(self.element(child, depth + 1)?),
                JSXChild::ExpressionContainer(c) => children.push(self.tree(
                    c.expression.as_expression().ok_or("empty JSX expression")?,
                    depth + 1,
                )?),
                JSXChild::Spread(_) => return Err("JSX spread children unsupported".into()),
            }
        }
        Ok(children)
    }

    fn component(mut self, f: &Function<'_>) -> Result<Component, String> {
        if f.r#async
            || f.generator
            || f.declare
            || f.params.rest.is_some()
            || f.params.items.len() > 1
            || f.this_param.is_some()
        {
            return Err("expected synchronous component with at most one props parameter".into());
        }
        if let Some(p) = f.params.items.first() {
            if p.initializer.is_some() || !p.decorators.is_empty() {
                return Err("default or decorated JSX props".into());
            }
            match &p.pattern {
                BindingPattern::BindingIdentifier(id) if id.name.len() <= 256 => {
                    self.root = Some(id.name.to_string());
                }
                BindingPattern::ObjectPattern(obj) if obj.rest.is_none() => {
                    for prop in &obj.properties {
                        let (
                            PropertyKey::StaticIdentifier(key),
                            BindingPattern::BindingIdentifier(id),
                        ) = (&prop.key, &prop.value)
                        else {
                            return Err("expected flat JSX props without defaults".into());
                        };
                        if key.name.len() > 256 || id.name.len() > 256 {
                            return Err("JSX binding exceeds budget".into());
                        }
                        if self
                            .props
                            .insert(id.name.to_string(), key.name.to_string())
                            .is_some()
                        {
                            return Err("duplicate prop binding".into());
                        }
                    }
                }
                _ => return Err("unsupported JSX prop pattern".into()),
            }
        }
        let body = f.body.as_ref().ok_or("missing component body")?;
        if !body.directives.is_empty() {
            return Err("component directives unsupported".into());
        }
        let mut statements = body.statements.as_slice();
        while let [Statement::VariableDeclaration(d), rest @ ..] = statements {
            self.declaration(d)?;
            statements = rest;
        }
        let tree = self.block(statements, 0)?;
        if !tree.static_events(false) {
            return Err("conditional click targets unsupported".into());
        }
        if self.elements == 0 {
            return Err("no JSX element".into());
        }
        Ok(Component {
            cost: self.nodes,
            locals: self.bindings.locals,
            initial: self.bindings.initial,
            events: self.bindings.events,
            start_byte: f.span.start,
            end_byte: f.span.end,
            tree,
        })
    }

    fn block(&mut self, statements: &[Statement<'_>], depth: usize) -> Result<Tree, String> {
        self.budget(depth)?;
        match statements {
            [Statement::ReturnStatement(r)] => {
                self.tree(r.argument.as_ref().ok_or("empty JSX return")?, depth + 1)
            }
            [Statement::IfStatement(branch), rest @ ..] if branch.alternate.is_none() => {
                let Statement::ReturnStatement(r) = &branch.consequent else {
                    return Err("expected conditional return".into());
                };
                Ok(Tree::Choice(
                    self.scalar(&branch.test, depth + 1)?,
                    Box::new(self.tree(r.argument.as_ref().ok_or("empty JSX return")?, depth + 1)?),
                    Box::new(self.block(rest, depth + 1)?),
                ))
            }
            _ => Err("expected only pure JSX returns".into()),
        }
    }
}

type Components = BTreeMap<String, Result<Component, String>>;

fn components(program: &Program<'_>, scope: &Scoping) -> Result<Components, String> {
    let mut imports = BTreeMap::new();
    for stmt in &program.body {
        let Statement::ImportDeclaration(d) = stmt else {
            continue;
        };
        if d.import_kind == ImportOrExportKind::Type || d.phase.is_some() || d.with_clause.is_some()
        {
            continue;
        }
        for spec in d.specifiers.iter().flatten() {
            let (name, export) = match spec {
                Specifier::ImportSpecifier(s) if s.import_kind != ImportOrExportKind::Type => {
                    (s.local.name, super::modules::identifier(&s.imported)?)
                }
                Specifier::ImportDefaultSpecifier(s) => (s.local.name, "default"),
                _ => continue,
            };
            let source = d.source.value.as_str().ok_or("invalid JSX import")?;
            if source.len() > 1024 || export.len() > 256 || name.len() > 256 {
                return Err("JSX import exceeds budget".into());
            }
            if imports
                .insert(name.to_string(), (source.to_owned(), export.to_owned()))
                .is_some()
            {
                return Err("duplicate JSX import".into());
            }
        }
    }
    let mut out = Components::new();
    for stmt in &program.body {
        let f = match stmt {
            Statement::FunctionDeclaration(f) => f,
            Statement::ExportDeclaration(d) => match &d.declaration {
                Declaration::FunctionDeclaration(f) => f,
                _ => continue,
            },
            Statement::ExportDefaultDeclaration(d) => match &d.declaration {
                ExportDefaultDeclarationKind::FunctionDeclaration(f) => f,
                _ => continue,
            },
            _ => continue,
        };
        let Some(id) = f.id.as_ref() else { continue };
        if id.name.len() > 256 {
            return Err("component name exceeds budget".into());
        }
        if !id.name.as_bytes()[0].is_ascii_uppercase() || f.body.is_none() {
            continue;
        }
        let result = if scope.get_root_binding(id.name).is_none_or(|sym| {
            id.symbol_id.get() != Some(sym)
                || scope
                    .get_resolved_references(sym)
                    .any(oxc_semantic::Reference::is_write)
        }) {
            Err("unresolved or reassigned component".to_owned())
        } else {
            Context {
                scope,
                imports: &imports,
                bindings: Bindings::default(),
                props: BTreeMap::new(),
                root: None,
                nodes: 0,
                elements: 0,
                mode: Mode::Component,
            }
            .component(f)
        };
        if out.insert(id.name.to_string(), result).is_some() || out.len() > 32 {
            return Err("ambiguous or excessive JSX declarations".into());
        }
    }
    Ok(out)
}

#[doc = "# Errors\nRejects invalid JSX modules or excessive or ambiguous component sets."]
pub fn lower_jsx(
    paths: [&str; 2],
    sources: [&str; 2],
) -> Result<BTreeMap<String, Result<JsxComparison, String>>, String> {
    let parse = |i: usize| {
        with_grammar(sources[i], grammar(paths[i])?, false, |program, scope| {
            components(program, scope)
        })
    };
    let left = parse(0).map_err(|e| format!("original: {e}"))?;
    let right = parse(1).map_err(|e| format!("candidate: {e}"))?;
    Ok(pair(left, right))
}

fn pair(
    mut left: Components,
    mut right: Components,
) -> BTreeMap<String, Result<JsxComparison, String>> {
    let names: BTreeSet<_> = left.keys().chain(right.keys()).cloned().collect();
    names
        .into_iter()
        .map(|name| {
            let value = match (left.remove(&name), right.remove(&name)) {
                (Some(Ok(a)), Some(Ok(b))) => JsxComparison::new([a, b]),
                (Some(Err(e)), _) => Err(format!("original: {e}")),
                (_, Some(Err(e))) => Err(format!("candidate: {e}")),
                _ => Err("component absent on one side".into()),
            };
            (name, value)
        })
        .collect()
}
