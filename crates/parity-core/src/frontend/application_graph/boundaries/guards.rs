use crate::frontend::emitted_jsx::{read, stable};
use oxc_ast::{
    AstKind,
    ast::{
        BindingPattern, Expression, FormalParameters, FunctionBody, IdentifierReference, Statement,
    },
};
use oxc_semantic::Semantic;
use oxc_span::{GetSpan, Span};

fn establishes(
    sem: &Semantic<'_>,
    test: &Expression<'_>,
    positive: bool,
    slot: u32,
    depth: u8,
) -> bool {
    if depth >= 8 {
        return false;
    }
    match test.without_parentheses() {
        Expression::Identifier(_) => positive && read(sem.scoping(), test) == Some(slot),
        Expression::UnaryExpression(u) if u.operator.as_str() == "!" => {
            establishes(sem, &u.argument, !positive, slot, depth + 1)
        }
        Expression::BinaryExpression(b)
            if matches!(
                (b.operator.as_str(), positive),
                ("!=", true) | ("==", false)
            ) =>
        {
            let pair = |x: &Expression<'_>, y: &Expression<'_>| {
                matches!(y.without_parentheses(), Expression::NullLiteral(_))
                    && read(sem.scoping(), x) == Some(slot)
            };
            pair(&b.left, &b.right) || pair(&b.right, &b.left)
        }
        Expression::LogicalExpression(b)
            if matches!(
                (b.operator.as_str(), positive),
                ("&&", true) | ("||", false)
            ) =>
        {
            establishes(sem, &b.left, positive, slot, depth + 1)
                || establishes(sem, &b.right, positive, slot, depth + 1)
        }
        _ => false,
    }
}

fn exits(statement: &Statement<'_>) -> bool {
    match statement {
        Statement::ReturnStatement(_) | Statement::ThrowStatement(_) => true,
        Statement::BlockStatement(b) => matches!(
            b.body.last(),
            Some(Statement::ReturnStatement(_) | Statement::ThrowStatement(_))
        ),
        _ => false,
    }
}

fn prior<T>(
    sem: &Semantic<'_>,
    body: &[Statement<'_>],
    pos: Span,
    slot: u32,
    check: &mut impl FnMut(&Expression<'_>, bool, u32) -> Option<T>,
) -> Option<(T, [u32; 2])> {
    let i = body.partition_point(|s| s.span().end <= pos.start);
    for stmt in body[..i].iter().rev().take(32) {
        let (test, subject) = match stmt {
            Statement::IfStatement(branch)
                if branch.alternate.is_none()
                    && (exits(&branch.consequent)
                        || matches!(
                            branch.consequent,
                            Statement::ContinueStatement(_) | Statement::BreakStatement(_)
                        )) =>
            {
                (&branch.test, slot)
            }
            Statement::ExpressionStatement(stmt) => {
                let Some((params, body, index)) = validator(sem, &stmt.expression, slot) else {
                    continue;
                };
                let BindingPattern::BindingIdentifier(id) = &params.items[index].pattern else {
                    continue;
                };
                let Some(key) = stable(sem.scoping(), id) else {
                    continue;
                };
                let Some(Statement::IfStatement(branch)) = body.statements.first() else {
                    continue;
                };
                if branch.alternate.is_some()
                    || !matches!(&branch.consequent, Statement::ThrowStatement(_))
                        && !matches!(&branch.consequent,Statement::BlockStatement(b) if matches!(b.body.as_slice(),[Statement::ThrowStatement(_)]))
                {
                    continue;
                }
                (&branch.test, key)
            }
            _ => continue,
        };
        if let Some(value) = check(test, false, subject) {
            return Some((value, [test.span().start, test.span().end]));
        }
    }
    None
}

fn validator<'a>(
    sem: &'a Semantic<'a>,
    expr: &Expression<'_>,
    slot: u32,
) -> Option<(&'a FormalParameters<'a>, &'a FunctionBody<'a>, usize)> {
    let Expression::CallExpression(call) = expr.without_parentheses() else {
        return None;
    };
    let Expression::Identifier(id) = call.callee.without_parentheses() else {
        return None;
    };
    if call.optional
        || call.arguments.len() > 16
        || call.arguments.iter().any(|a| a.as_expression().is_none())
    {
        return None;
    }
    let scope = sem.scoping();
    let symbol = scope.get_reference(id.reference_id.get()?).symbol_id()?;
    let AstKind::Function(f) = sem.symbol_declaration(symbol).kind() else {
        return None;
    };
    if f.r#async
        || f.generator
        || !f.is_function_declaration()
        || stable(scope, f.id.as_ref()?)? != scope.symbol_span(symbol).start
    {
        return None;
    }
    let index = call
        .arguments
        .iter()
        .position(|a| a.as_expression().and_then(|e| read(scope, e)) == Some(slot))?;
    f.params.items.get(index)?.initializer.is_none().then_some((
        &f.params,
        f.body.as_deref()?,
        index,
    ))
}

fn guard_subject(
    sem: &Semantic<'_>,
    id: &IdentifierReference<'_>,
) -> Option<(oxc_semantic::NodeId, u32)> {
    let scope = sem.scoping();
    let reference = scope.get_reference(id.reference_id.get()?);
    let symbol = reference.symbol_id()?;
    if !(scope.symbol_flags(symbol).is_const_variable()
        || matches!(
            sem.symbol_declaration(symbol).kind(),
            AstKind::FormalParameter(_)
        ))
        || scope.symbol_flags(symbol).is_import()
        || !scope.symbol_redeclarations(symbol).is_empty()
        || scope.root_scope_flags().contains_direct_eval()
        || scope
            .get_resolved_references(symbol)
            .any(oxc_semantic::Reference::is_write)
    {
        return None;
    }
    let slot = scope.symbol_span(symbol).start;
    Some((reference.node_id(), slot))
}

fn condition<'a>(
    sem: &'a Semantic<'a>,
    mut test: &'a Expression<'a>,
    mut positive: bool,
) -> (&'a Expression<'a>, bool) {
    for _ in 0..8 {
        match test.without_parentheses() {
            Expression::UnaryExpression(op) if op.operator.as_str() == "!" => {
                positive = !positive;
                test = &op.argument;
            }
            Expression::Identifier(id) => {
                let Some(symbol) = id
                    .reference_id
                    .get()
                    .and_then(|r| sem.scoping().get_reference(r).symbol_id())
                else {
                    break;
                };
                let AstKind::VariableDeclarator(d) = sem.symbol_declaration(symbol).kind() else {
                    break;
                };
                let BindingPattern::BindingIdentifier(binding) = &d.id else {
                    break;
                };
                if !sem.scoping().symbol_flags(symbol).is_const_variable()
                    || binding.symbol_id.get() != Some(symbol)
                    || stable(sem.scoping(), binding).is_none()
                {
                    break;
                }
                let Some(source) = d.init.as_ref() else { break };
                test = source;
            }
            _ => break,
        }
    }
    (test, positive)
}

fn guarded<T>(
    sem: &Semantic<'_>,
    id: &IdentifierReference<'_>,
    mut check: impl FnMut(&Expression<'_>, bool, u32) -> Option<T>,
) -> Option<(T, [u32; 2])> {
    let (node, slot) = guard_subject(sem, id)?;
    let pos = id.span;
    for ancestor in sem.nodes().ancestor_kinds(node).take(32) {
        let (test, positive) = match ancestor {
            AstKind::Function(_) | AstKind::ArrowFunctionExpression(_) | AstKind::Class(_) => break,
            AstKind::LogicalExpression(b)
                if b.right.span().contains_inclusive(pos)
                    && matches!(b.operator.as_str(), "&&" | "||") =>
            {
                (&b.left, b.operator.as_str() == "&&")
            }
            AstKind::ConditionalExpression(b) if !b.test.span().contains_inclusive(pos) => {
                (&b.test, b.consequent.span().contains_inclusive(pos))
            }
            AstKind::IfStatement(b) if !b.test.span().contains_inclusive(pos) => {
                (&b.test, b.consequent.span().contains_inclusive(pos))
            }
            AstKind::BlockStatement(b) => {
                if let Some(result) = prior(sem, &b.body, pos, slot, &mut check) {
                    return Some(result);
                }
                continue;
            }
            AstKind::FunctionBody(b) => {
                if let Some(result) = prior(sem, &b.statements, pos, slot, &mut check) {
                    return Some(result);
                }
                continue;
            }
            _ => continue,
        };
        if let Some(value) = check(test, positive, slot) {
            return Some((value, [test.span().start, test.span().end]));
        }
    }
    None
}

pub(super) fn nonnull(sem: &Semantic<'_>, id: &IdentifierReference<'_>) -> Option<[u32; 2]> {
    guarded(sem, id, |test, positive, slot| {
        establishes(sem, test, positive, slot, 0).then_some(())
    })
    .map(|((), span)| span)
}

pub(super) fn comparison(
    sem: &Semantic<'_>,
    test: &Expression<'_>,
    positive: bool,
    slot: u32,
    depth: u8,
) -> Option<&'static str> {
    if depth >= 8 {
        return None;
    }
    match test.without_parentheses() {
        Expression::UnaryExpression(u) if u.operator.as_str() == "!" => {
            comparison(sem, &u.argument, !positive, slot, depth + 1)
        }
        Expression::LogicalExpression(l) if matches!(l.operator.as_str(), "||" | "&&") => {
            let left = comparison(sem, &l.left, positive, slot, depth + 1);
            let right = comparison(sem, &l.right, positive, slot, depth + 1);
            if (l.operator.as_str() == "&&") == positive {
                left.or(right)
            } else {
                left.filter(|_| left == right)
            }
        }
        Expression::BinaryExpression(c)
            if matches!(
                (c.operator.as_str(), positive),
                ("===", true) | ("!==", false)
            ) =>
        {
            let pair = |a: &Expression<'_>, b: &Expression<'_>| {
                if read(sem.scoping(), a) == Some(slot) {
                    return match b.without_parentheses() {
                        Expression::BooleanLiteral(_) => Some("boolean"),
                        Expression::NumericLiteral(_) => Some("number"),
                        Expression::StringLiteral(_) => Some("string"),
                        Expression::BigIntLiteral(_) => Some("bigint"),
                        Expression::NullLiteral(_) => Some("null"),
                        _ => None,
                    };
                }
                let Expression::UnaryExpression(u) = a.without_parentheses() else {
                    return None;
                };
                let Expression::StringLiteral(t) = b.without_parentheses() else {
                    return None;
                };
                if u.operator.as_str() != "typeof" || read(sem.scoping(), &u.argument) != Some(slot)
                {
                    return None;
                }
                match t.value.as_str()? {
                    "string" => Some("string"),
                    "number" => Some("number"),
                    "boolean" => Some("boolean"),
                    "bigint" => Some("bigint"),
                    _ => None,
                }
            };
            pair(&c.left, &c.right).or_else(|| pair(&c.right, &c.left))
        }
        _ => None,
    }
}

pub(super) fn primitive(
    sem: &Semantic<'_>,
    id: &IdentifierReference<'_>,
) -> Option<(&'static str, [u32; 2])> {
    guarded(sem, id, |test, positive, slot| {
        comparison(sem, test, positive, slot, 0)
    })
}

pub(super) fn builtin_test(
    sem: &Semantic<'_>,
    id: &IdentifierReference<'_>,
) -> Option<(&'static str, [u32; 2])> {
    guarded(sem, id, |test, positive, slot| {
        builtin(sem, test, positive, slot, 0)
    })
}

fn builtin(
    sem: &Semantic<'_>,
    test: &Expression<'_>,
    positive: bool,
    slot: u32,
    depth: u8,
) -> Option<&'static str> {
    if depth >= 8 {
        return None;
    }
    if let Expression::LogicalExpression(b) = test.without_parentheses()
        && matches!(
            (b.operator.as_str(), positive),
            ("&&", true) | ("||", false)
        )
    {
        return builtin(sem, &b.left, positive, slot, depth + 1)
            .or_else(|| builtin(sem, &b.right, positive, slot, depth + 1));
    }
    let (test, positive) = match test.without_parentheses() {
        Expression::UnaryExpression(u) if u.operator.as_str() == "!" => (&u.argument, !positive),
        _ => (test, positive),
    };
    let Expression::CallExpression(c) = test.without_parentheses() else {
        return None;
    };
    if !positive
        || c.optional
        || c.arguments.len() != 1
        || read(sem.scoping(), c.arguments[0].as_expression()?) != Some(slot)
    {
        return None;
    }
    let Expression::StaticMemberExpression(m) = c.callee.without_parentheses() else {
        return None;
    };
    let Expression::Identifier(base) = m.object.without_parentheses() else {
        return None;
    };
    if m.optional
        || sem
            .scoping()
            .get_reference(base.reference_id.get()?)
            .symbol_id()
            .is_some()
    {
        return None;
    }
    match (base.name.as_str(), m.property.name.as_str()) {
        ("Number", "isFinite" | "isNaN" | "isSafeInteger" | "isInteger") => Some("number"),
        ("Array", "isArray") => Some("array"),
        _ => None,
    }
}

fn receiver(sem: &Semantic<'_>, e: &Expression<'_>, slot: u32, left: &mut usize) -> Option<Span> {
    *left = left.checked_sub(1)?;
    let mut sub = |v: &Expression<'_>| receiver(sem, v, slot, left);
    match e.without_parentheses() {
        Expression::StaticMemberExpression(m) if !m.optional => {
            if read(sem.scoping(), &m.object) == Some(slot) {
                Some(m.span)
            } else {
                sub(&m.object)
            }
        }
        Expression::ComputedMemberExpression(m) if !m.optional => {
            if read(sem.scoping(), &m.object) == Some(slot) {
                Some(m.span)
            } else {
                sub(&m.object).or_else(|| sub(&m.expression))
            }
        }
        Expression::BinaryExpression(b) => sub(&b.left).or_else(|| sub(&b.right)),
        Expression::LogicalExpression(b) => sub(&b.left),
        Expression::ConditionalExpression(c) => sub(&c.test),
        Expression::UnaryExpression(u) => sub(&u.argument),
        Expression::AwaitExpression(a) => sub(&a.argument),
        Expression::CallExpression(c) if !c.optional && c.arguments.len() <= 16 => {
            if let Some(span) = validated_argument(sem, c, slot) {
                return Some(span);
            }
            if let Some((params, _, index)) = validator(sem, e, slot)
                && matches!(
                    &params.items[index].pattern,
                    BindingPattern::ObjectPattern(_) | BindingPattern::ArrayPattern(_)
                )
            {
                return Some(c.span);
            }
            sub(&c.callee).or_else(|| c.arguments.iter().find_map(|a| sub(a.as_expression()?)))
        }
        _ => None,
    }
}

pub(super) fn prior_read(sem: &Semantic<'_>, id: &IdentifierReference<'_>) -> Option<[u32; 2]> {
    let (node, slot) = guard_subject(sem, id)?;
    let mut remaining = 128;
    let mut check =
        |e: &Expression<'_>| receiver(sem, e, slot, &mut remaining).map(|s| [s.start, s.end]);
    for node in sem.nodes().ancestor_kinds(node).take(32) {
        let body = match node {
            AstKind::FunctionBody(f) => &f.statements,
            AstKind::BlockStatement(b) => &b.body,
            AstKind::Function(_) | AstKind::ArrowFunctionExpression(_) | AstKind::Class(_) => break,
            _ => {
                let prior = match node {
                    AstKind::IfStatement(i) => Some(&i.test),
                    AstKind::SwitchStatement(s) => Some(&s.discriminant),
                    AstKind::ForOfStatement(s) => Some(&s.right),
                    AstKind::WhileStatement(s) => Some(&s.test),
                    AstKind::ConditionalExpression(c) => Some(&c.test),
                    AstKind::BinaryExpression(b) => Some(&b.left),
                    AstKind::LogicalExpression(l) => Some(&l.left),
                    AstKind::CallExpression(c) if !c.optional => {
                        for a in c.arguments.iter().take(16) {
                            if a.span().end > id.span.start {
                                break;
                            }
                            if let Some(span) = a.as_expression().and_then(&mut check) {
                                return Some(span);
                            }
                        }
                        Some(&c.callee)
                    }
                    _ => None,
                };
                if let Some(e) = prior
                    && e.span().end <= id.span.start
                    && let Some(span) = check(e)
                {
                    return Some(span);
                }
                continue;
            }
        };
        let end = body.partition_point(|s| s.span().end <= id.span.start);
        for stmt in body[..end].iter().rev().take(16) {
            let span = match stmt {
                Statement::ExpressionStatement(e) => check(&e.expression),
                Statement::IfStatement(i) => check(&i.test),
                Statement::VariableDeclaration(d) => d.declarations.iter().take(16).find_map(|v| {
                    let init = v.init.as_ref()?;
                    if matches!(
                        &v.id,
                        BindingPattern::ObjectPattern(_) | BindingPattern::ArrayPattern(_)
                    ) && read(sem.scoping(), init) == Some(slot)
                    {
                        Some([v.span.start, v.span.end])
                    } else {
                        check(init)
                    }
                }),
                _ => None,
            };
            if span.is_some() {
                return span;
            }
        }
    }
    None
}

fn validated_argument(
    sem: &Semantic<'_>,
    c: &oxc_ast::ast::CallExpression<'_>,
    slot: u32,
) -> Option<Span> {
    let [arg] = c.arguments.as_slice() else {
        return None;
    };
    if read(sem.scoping(), arg.as_expression()?) != Some(slot) {
        return None;
    }
    let Expression::ArrowFunctionExpression(f) = c.callee.without_parentheses() else {
        return None;
    };
    let [p] = f.params.items.as_slice() else {
        return None;
    };
    let BindingPattern::BindingIdentifier(id) = &p.pattern else {
        return None;
    };
    if p.initializer.is_some() || f.params.rest.is_some() {
        return None;
    }
    let Statement::ReturnStatement(exit) = f.get_function_body()?.statements.last()? else {
        return None;
    };
    if read(sem.scoping(), exit.argument.as_ref()?) != Some(id.span.start) {
        return None;
    }
    checked_input(sem, c).map(|[start, end]| Span::new(start, end))
}

pub(super) fn checked_input(
    sem: &Semantic<'_>,
    c: &oxc_ast::ast::CallExpression<'_>,
) -> Option<[u32; 2]> {
    let Expression::ArrowFunctionExpression(f) = c.callee.without_parentheses() else {
        return None;
    };
    if f.r#async || c.optional {
        return None;
    }
    let [
        Statement::IfStatement(test),
        Statement::ReturnStatement(exit),
    ] = f.get_function_body()?.statements.as_slice()
    else {
        return None;
    };
    if test.alternate.is_some() || !matches!(test.consequent, Statement::ThrowStatement(_)) {
        return None;
    }
    let Expression::Identifier(id) = exit.argument.as_ref()?.without_parentheses() else {
        return None;
    };
    nonnull(sem, id)
        .or_else(|| primitive(sem, id).and_then(|(k, span)| (k != "null").then_some(span)))
}

pub(super) fn alias_exclusion(
    sem: &Semantic<'_>,
    id: &IdentifierReference<'_>,
) -> Option<(&'static str, [u32; 2])> {
    guarded(sem, id, |test, positive, slot| {
        let (source, truth) = condition(sem, test, positive);
        if source.span() == test.span() {
            return None;
        }
        excluded(sem, source, truth, slot, 0)
    })
}

pub(super) fn exclusion(
    sem: &Semantic<'_>,
    id: &IdentifierReference<'_>,
) -> Option<(&'static str, [u32; 2])> {
    guarded(sem, id, |test, positive, slot| {
        if establishes(sem, test, positive, slot, 0) {
            return Some("both");
        }
        excluded(sem, test, positive, slot, 0)
    })
}

fn excluded(
    sem: &Semantic<'_>,
    test: &Expression<'_>,
    positive: bool,
    slot: u32,
    depth: u8,
) -> Option<&'static str> {
    if depth >= 8 {
        return None;
    }
    match test.without_parentheses() {
        Expression::UnaryExpression(u) if u.operator.as_str() == "!" => {
            return excluded(sem, &u.argument, !positive, slot, depth + 1);
        }
        Expression::LogicalExpression(l)
            if matches!(
                (l.operator.as_str(), positive),
                ("&&", true) | ("||", false)
            ) =>
        {
            let a = excluded(sem, &l.left, positive, slot, depth + 1);
            let b = excluded(sem, &l.right, positive, slot, depth + 1);
            return if a.is_some() && b.is_some() && a != b {
                Some("both")
            } else {
                a.or(b)
            };
        }
        _ => (),
    }
    let Expression::BinaryExpression(b) = test.without_parentheses() else {
        return None;
    };
    if !matches!(
        (b.operator.as_str(), positive),
        ("!==", true) | ("===", false)
    ) {
        return None;
    }
    let check = |a: &Expression<'_>, v: &Expression<'_>| {
        if read(sem.scoping(), a) != Some(slot) {
            return None;
        }
        match v.without_parentheses() {
            Expression::NullLiteral(_) => Some("null"),
            Expression::Identifier(name)
                if name.name == "undefined" && read(sem.scoping(), v).is_none() =>
            {
                Some("undefined")
            }
            _ => None,
        }
    };
    check(&b.left, &b.right).or_else(|| check(&b.right, &b.left))
}

pub(super) fn predicate(
    sem: &Semantic<'_>,
    id: &IdentifierReference<'_>,
) -> Option<(u32, [u32; 2])> {
    fn test(
        sem: &Semantic<'_>,
        e: &Expression<'_>,
        positive: bool,
        slot: u32,
        depth: u8,
    ) -> Option<u32> {
        if depth >= 8 {
            return None;
        }
        match e.without_parentheses() {
            Expression::UnaryExpression(u) if u.operator.as_str() == "!" => {
                test(sem, &u.argument, !positive, slot, depth + 1)
            }
            Expression::LogicalExpression(l)
                if matches!(
                    (l.operator.as_str(), positive),
                    ("&&", true) | ("||", false)
                ) =>
            {
                test(sem, &l.right, positive, slot, depth + 1)
                    .or_else(|| test(sem, &l.left, positive, slot, depth + 1))
            }
            Expression::CallExpression(c)
                if positive
                    && !c.optional
                    && c.arguments.len() == 1
                    && read(sem.scoping(), c.arguments[0].as_expression()?) == Some(slot) =>
            {
                read(sem.scoping(), &c.callee)
            }
            _ => None,
        }
    }
    guarded(sem, id, |e, positive, slot| test(sem, e, positive, slot, 0))
}

pub(super) fn tag(
    sem: &Semantic<'_>,
    id: &IdentifierReference<'_>,
) -> Option<((String, bool), [u32; 2])> {
    guarded(sem, id, |e, positive, slot| {
        let (test, truth) = match e.without_parentheses() {
            Expression::UnaryExpression(u) if u.operator.as_str() == "!" => {
                (&u.argument, !positive)
            }
            _ => (e, positive),
        };
        let Expression::StaticMemberExpression(m) = test.without_parentheses() else {
            return None;
        };
        (!m.optional && m.property.name.len() <= 64 && read(sem.scoping(), &m.object) == Some(slot))
            .then(|| (m.property.name.to_string(), truth))
    })
}
