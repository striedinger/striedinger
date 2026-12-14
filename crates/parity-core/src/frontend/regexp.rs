use super::{
    BindingPattern, Expression, Statement, VariableDeclarationKind, bindings, continuations,
    parse_bounded,
};
use oxc_ast::{AstKind, ast::RegExpLiteral};
use oxc_regular_expression::ast::{
    BoundaryAssertionKind, CharacterClassContents, CharacterClassContentsKind,
    CharacterClassEscapeKind, Disjunction, Term,
};
use oxc_semantic::Semantic;
use oxc_span::{ContentEq, SourceType};
use serde::Serialize;
use std::collections::BTreeMap;

#[derive(Serialize)]
pub struct RegExpSite {
    method: &'static str,
    literals: [[u32; 2]; 2],
    unicode_side: usize,
    #[serde(skip_serializing_if = "Option::is_none")]
    binding: Option<[Uses; 2]>,
    #[serde(skip_serializing_if = "Option::is_none")]
    dot_tail: Option<DotTail>,
    #[serde(skip_serializing_if = "Option::is_none")]
    run_model: Option<&'static str>,
    #[serde(skip_serializing_if = "Option::is_none")]
    empty_replacements: Option<[[u32; 2]; 2]>,
    #[serde(skip_serializing_if = "Option::is_none")]
    ascii_letters: Option<LetterRule>,
    #[serde(skip_serializing_if = "Option::is_none")]
    case_folding: Option<&'static str>,
}

#[derive(Serialize)]
struct LetterRule {
    model: &'static str,
    theorem: &'static str,
    sha256: String,
    checked_during_emission: bool,
}

#[derive(Serialize)]
struct Uses {
    declaration: [u32; 2],
    references: Vec<[u32; 2]>,
}

pub struct RegExpEquivalence {
    pub binding_commas: Option<[Vec<u32>; 2]>,
    pub sites: Vec<RegExpSite>,
    pub canonical: String,
}

const CASE_INVARIANT_RANGES: [(u32, u32); 5] = [
    (0xa0, 0xb4),
    (0xb6, 0xbf),
    (0xd7, 0xd7),
    (0xf7, 0xf7),
    (0x2000, 0x206f),
];

fn units(min: u32, max: u32, folded: bool) -> bool {
    if min > max {
        return false;
    }
    if !folded {
        return max <= 0xffff && (max < 0xd800 || min > 0xdfff);
    }
    if max < 128 {
        return b"KkSs"
            .iter()
            .all(|&c| !(min..=max).contains(&u32::from(c)));
    }
    CASE_INVARIANT_RANGES
        .iter()
        .any(|&(lo, hi)| lo <= min && max <= hi)
}

fn positive(kind: CharacterClassEscapeKind, folded: bool) -> bool {
    if folded {
        return matches!(
            kind,
            CharacterClassEscapeKind::D | CharacterClassEscapeKind::S
        );
    }
    matches!(
        kind,
        CharacterClassEscapeKind::D | CharacterClassEscapeKind::W | CharacterClassEscapeKind::S
    )
}

fn member(item: &CharacterClassContents<'_>, folded: bool) -> bool {
    match item {
        CharacterClassContents::Character(c) => units(c.value, c.value, folded),
        CharacterClassContents::CharacterClassRange(r) => units(r.min.value, r.max.value, folded),
        CharacterClassContents::CharacterClassEscape(e) => positive(e.kind, folded),
        _ => false,
    }
}

fn consumes(term: &Term<'_>, depth: u8, folded: bool) -> Option<bool> {
    if depth > 32 {
        return None;
    }
    match term {
        Term::BoundaryAssertion(a)
            if matches!(
                a.kind,
                BoundaryAssertionKind::Start | BoundaryAssertionKind::End
            ) =>
        {
            Some(false)
        }
        Term::Character(c) if units(c.value, c.value, folded) => Some(true),
        Term::CharacterClassEscape(e) if positive(e.kind, folded) => Some(true),
        Term::CharacterClass(c)
            if !c.negative
                && !c.strings
                && c.kind == CharacterClassContentsKind::Union
                && !c.body.is_empty()
                && c.body.iter().all(|item| member(item, folded)) =>
        {
            Some(true)
        }
        Term::IgnoreGroup(g) if g.modifiers.is_none() => {
            required(&g.body, depth + 1, folded, false)
        }
        Term::CapturingGroup(g) if g.name.is_none() => required(&g.body, depth + 1, folded, false),
        Term::Quantifier(q) if q.min <= 65535 && q.max.is_none_or(|n| n <= 65535) => {
            let mandatory = consumes(&q.body, depth + 1, folded)?;
            Some(mandatory && q.min > 0)
        }
        _ => None,
    }
}

fn required(body: &Disjunction<'_>, depth: u8, folded: bool, anchors: bool) -> Option<bool> {
    let mut all = !body.body.is_empty();
    for branch in &body.body {
        let mut required = false;
        for term in &branch.body {
            required |= consumes(term, depth, folded)?
                || (anchors && matches!(term, Term::BoundaryAssertion(_)));
        }
        all &= required;
    }
    Some(all)
}

struct Receiver<'a> {
    method: &'static str,
    literal: &'a RegExpLiteral<'a>,
    binding: Option<Uses>,
    empty_replacement: Option<[u32; 2]>,
}

fn operand<'a>(
    call: &'a super::CallExpression<'a>,
    strings: bool,
) -> Option<(&'static str, &'a Expression<'a>)> {
    let Expression::StaticMemberExpression(m) = &call.callee else {
        return None;
    };
    if call.optional || (m.optional && m.property.name != "replace") {
        return None;
    }
    let args = call.arguments.as_slice();
    let name = m.property.name.as_str();
    if matches!(args, [arg] if arg.as_expression().is_some()) {
        match name {
            "test" => return Some(("test", &m.object)),
            "exec" => return Some(("exec", &m.object)),
            _ => {}
        }
    }
    if !strings
        || !matches!(
            &m.object,
            Expression::Identifier(_)
                | Expression::StringLiteral(_)
                | Expression::TemplateLiteral(_)
                | Expression::CallExpression(_)
                | Expression::StaticMemberExpression(_)
                | Expression::ComputedMemberExpression(_)
        )
    {
        return None;
    }
    let method = match (name, args) {
        ("match", [_]) => "match",
        ("split", [_]) => "split",
        ("replace", [_, arg]) if arg.as_expression().is_some() => "replace",
        ("replaceAll", [_, arg]) if arg.as_expression().is_some() => "replaceAll",
        _ => return None,
    };
    let operand = args.first()?.as_expression()?;
    if m.optional && !matches!(operand, Expression::RegExpLiteral(_)) {
        return None;
    }
    Some((method, operand))
}

fn stored<'a>(
    semantic: &Semantic<'a>,
    allowed: &BTreeMap<u32, &'static str>,
    decl: &'a oxc_ast::ast::VariableDeclarator<'a>,
) -> Option<Receiver<'a>> {
    let BindingPattern::BindingIdentifier(id) = &decl.id else {
        return None;
    };
    let Expression::RegExpLiteral(literal) = decl.init.as_ref()? else {
        return None;
    };
    let symbol = id.symbol_id.get()?;
    let scope = semantic.scoping();
    if !scope.symbol_redeclarations(symbol).is_empty() {
        return None;
    }
    let mut method = None;
    let mut references = Vec::new();
    for r in scope.get_resolved_references(symbol) {
        if r.is_write() || references.len() >= 128 {
            return None;
        }
        let AstKind::IdentifierReference(reference) = semantic.nodes().kind(r.node_id()) else {
            return None;
        };
        let current = *allowed.get(&reference.span.start)?;
        if method.is_some_and(|previous| previous != current) {
            return None;
        }
        method = Some(current);
        references.push([reference.span.start, reference.span.end]);
    }
    references.sort_unstable();
    Some(Receiver {
        method: method?,
        literal,
        empty_replacement: None,
        binding: Some(Uses {
            declaration: [id.span.start, id.span.end],
            references,
        }),
    })
}

fn receivers<'a>(semantic: &Semantic<'a>, strings: bool) -> Vec<Receiver<'a>> {
    let mut result = Vec::new();
    let mut allowed = BTreeMap::new();
    for node in semantic.nodes().iter() {
        let AstKind::CallExpression(call) = node.kind() else {
            continue;
        };
        if let Some((method, expr)) = operand(call, strings) {
            match expr {
                Expression::RegExpLiteral(literal) => result.push(Receiver {
                    method,
                    literal,
                    binding: None,
                    empty_replacement: match (method, call.arguments.as_slice()) {
                        ("replaceAll", [_, arg]) => {
                            arg.as_expression().and_then(|expr| match expr {
                                Expression::StringLiteral(s) if s.value.is_empty() => {
                                    Some([s.span.start, s.span.end])
                                }
                                _ => None,
                            })
                        }
                        _ => None,
                    },
                }),
                Expression::Identifier(id) if strings => {
                    allowed.insert(id.span.start, method);
                }
                _ => {}
            }
        }
    }
    if !allowed.is_empty() && !continuations::dynamic(semantic) {
        for statement in &semantic.nodes().program().body {
            if let Statement::VariableDeclaration(vars) = statement
                && vars.kind == VariableDeclarationKind::Const
            {
                result.extend(
                    vars.declarations
                        .iter()
                        .filter_map(|d| stored(semantic, &allowed, d)),
                );
            }
        }
    }
    result.sort_unstable_by_key(|r| r.literal.span.start);
    result
}

#[derive(Clone, Copy, PartialEq, Eq)]
enum Policy {
    Direct,
    Strings,
    Unicode17,
}

enum Pattern {
    AsciiLetters,
    Bmp,
    Folded,
    GreedyRun,
    Deletion,
    DotTail(DotTail),
}

#[derive(Clone, Copy, PartialEq, Eq, Serialize)]
struct DotTail {
    from_start: bool,
    prefix_units: usize,
    suffix_units: usize,
    captured: bool,
}

fn dot_tail(body: &Disjunction<'_>) -> Option<DotTail> {
    let [branch] = body.body.as_slice() else {
        return None;
    };
    let [terms @ .., Term::BoundaryAssertion(end)] = branch.body.as_slice() else {
        return None;
    };
    if end.kind != BoundaryAssertionKind::End {
        return None;
    }
    let (from_start, terms) = match terms {
        [Term::BoundaryAssertion(start), rest @ ..]
            if start.kind == BoundaryAssertionKind::Start =>
        {
            (true, rest)
        }
        _ => (false, terms),
    };
    let literal = |t: &Term<'_>| matches!(t, Term::Character(c) if (32..=126).contains(&c.value));
    let prefix_units = terms.iter().position(|term| !literal(term))?;
    let [middle, suffix @ ..] = &terms[prefix_units..] else {
        return None;
    };
    if !(1..=32).contains(&prefix_units) || suffix.len() > 32 || !suffix.iter().all(literal) {
        return None;
    }
    let (captured, repeat) = match middle {
        Term::CapturingGroup(group) if group.name.is_none() => {
            let [single] = group.body.body.as_slice() else {
                return None;
            };
            let [Term::Quantifier(q)] = single.body.as_slice() else {
                return None;
            };
            (true, q)
        }
        Term::Quantifier(q) => (false, q),
        _ => return None,
    };
    (repeat.greedy
        && repeat.min == 0
        && repeat.max.is_none()
        && matches!(repeat.body, Term::Dot(_)))
    .then_some(DotTail {
        from_start,
        prefix_units,
        suffix_units: suffix.len(),
        captured,
    })
}

fn greedy_run(body: &Disjunction<'_>) -> bool {
    let [branch] = body.body.as_slice() else {
        return false;
    };
    let [Term::Quantifier(q)] = branch.body.as_slice() else {
        return false;
    };
    if !q.greedy || q.min != 1 || q.max.is_some() {
        return false;
    }
    run_atom(&q.body)
}

fn single_atom(body: &Disjunction<'_>) -> bool {
    matches!(body.body.as_slice(), [branch] if matches!(branch.body.as_slice(), [atom] if run_atom(atom)))
}

fn run_atom(term: &Term<'_>) -> bool {
    match term {
        Term::Dot(_) => true,
        Term::CharacterClassEscape(e) => matches!(
            e.kind,
            CharacterClassEscapeKind::NegativeD
                | CharacterClassEscapeKind::NegativeW
                | CharacterClassEscapeKind::NegativeS
        ),
        Term::CharacterClass(c) => {
            c.negative
                && !c.strings
                && c.kind == CharacterClassContentsKind::Union
                && !c.body.is_empty()
                && c.body.iter().all(|item| member(item, false))
        }
        _ => false,
    }
}

fn grammar(
    plain: &str,
    method: &str,
    policy: Policy,
    [a, b]: [&RegExpLiteral<'_>; 2],
) -> Option<Pattern> {
    let (pattern, flags) = plain.rsplit_once('/')?;
    let folded = flags.ends_with('i');
    if pattern.len() > 513 || (folded && policy != Policy::Unicode17) {
        return None;
    }
    let base = flags.strip_suffix('i').unwrap_or(flags);
    let valid = match method {
        "replaceAll" => base == "g",
        "replace" | "match" => matches!(base, "" | "g"),
        _ => base.is_empty(),
    };
    if !valid {
        return None;
    }
    let anchors = policy != Policy::Direct && matches!(method, "test" | "exec");
    let original = a.regex.pattern.pattern.as_deref()?;
    let candidate = b.regex.pattern.pattern.as_deref()?;
    if !original.content_eq(candidate) {
        return None;
    }
    if flags.is_empty()
        && matches!(method, "test" | "exec" | "match" | "replace")
        && let Some(tail) = dot_tail(&original.body)
        && dot_tail(&candidate.body) == Some(tail)
    {
        return Some(Pattern::DotTail(tail));
    }
    if !folded
        && pattern.ends_with('+')
        && greedy_run(&original.body)
        && greedy_run(&candidate.body)
    {
        return Some(Pattern::GreedyRun);
    }
    if flags == "g"
        && method == "replaceAll"
        && single_atom(&original.body)
        && single_atom(&candidate.body)
    {
        return Some(Pattern::Deletion);
    }
    (required(&original.body, 0, folded, anchors)?
        && required(&candidate.body, 0, folded, anchors)?)
    .then_some(if folded {
        Pattern::Folded
    } else {
        Pattern::Bmp
    })
}

const LEGACY_LETTERS: &str = "/[a-z]/gi";
const EXPLICIT_LETTERS: &str = "/[A-Za-z]/gu";

fn classify<'a>(
    before: &'a str,
    after: &'a str,
    method: &str,
    policy: Policy,
    patterns: [&RegExpLiteral<'_>; 2],
) -> Option<(usize, &'a str, Pattern)> {
    if method == "replaceAll" && policy != Policy::Direct {
        match (before, after) {
            (LEGACY_LETTERS, EXPLICIT_LETTERS) => return Some((1, before, Pattern::AsciiLetters)),
            (EXPLICIT_LETTERS, LEGACY_LETTERS) => return Some((0, after, Pattern::AsciiLetters)),
            _ => {}
        }
    }
    let (unicode_side, plain) = if before.strip_suffix('u') == Some(after) {
        (0, after)
    } else if after.strip_suffix('u') == Some(before) {
        (1, before)
    } else {
        return None;
    };
    Some((
        unicode_side,
        plain,
        grammar(plain, method, policy, patterns)?,
    ))
}

fn compare(
    sources: [&str; 2],
    [left, right]: [Vec<Receiver<'_>>; 2],
    policy: Policy,
) -> Option<RegExpEquivalence> {
    if left.len() != right.len() {
        return None;
    }
    let mut sites = Vec::new();
    let mut canonical = String::with_capacity(sources[0].len());
    let mut cursor = [0, 0];
    for (first, second) in left.into_iter().zip(right) {
        let method = first.method;
        let patterns = [first.literal, second.literal];
        if method != second.method {
            return None;
        }
        let literals = patterns.map(|r| [r.span.start, r.span.end]);
        let [[x, y], [u, v]] = literals.map(|span| span.map(|i| i as usize));
        let before = sources[0].get(x..y)?;
        let after = sources[1].get(u..v)?;
        if before == after {
            continue;
        }
        if sites.len() >= 128 || sources[0].get(cursor[0]..x)? != sources[1].get(cursor[1]..u)? {
            return None;
        }
        let (unicode_side, plain, rule) = classify(before, after, method, policy, patterns)?;
        let empty_replacements = match rule {
            Pattern::Deletion => Some([first.empty_replacement?, second.empty_replacement?]),
            _ => None,
        };
        let binding = match (first.binding, second.binding) {
            (None, None) => None,
            (Some(x), Some(y))
                if !matches!(rule, Pattern::AsciiLetters)
                    && x.references.len() == y.references.len() =>
            {
                Some([x, y])
            }
            _ => return None,
        };
        canonical.push_str(sources[0].get(cursor[0]..x)?);
        canonical.push_str(plain);
        cursor = [y, v];
        sites.push(RegExpSite {
            method,
            literals,
            unicode_side,
            binding,
            dot_tail: match rule {
                Pattern::DotTail(tail) => Some(tail),
                _ => None,
            },
            empty_replacements,
            run_model: matches!(
                rule,
                Pattern::GreedyRun | Pattern::DotTail(_) | Pattern::Deletion
            )
            .then_some("unicode-runs-v1"),
            ascii_letters: matches!(rule, Pattern::AsciiLetters).then(|| LetterRule {
                model: "ascii-letters-v1",
                theorem: "Parity.AsciiLetters.sameTrace",
                sha256: crate::sha256(include_bytes!("../../proofs/AsciiLetters.lean")),
                checked_during_emission: false,
            }),
            case_folding: matches!(rule, Pattern::Folded).then_some("17.0.0"),
        });
    }
    let tail = sources[0].get(cursor[0]..)?;
    if sites.is_empty() || tail != sources[1].get(cursor[1]..)? {
        return None;
    }
    canonical.push_str(tail);
    Some(RegExpEquivalence {
        binding_commas: None,
        sites,
        canonical,
    })
}

#[doc = "Requires standard `RegExp` test and exec intrinsics throughout evaluation.\n# Errors\nRejects invalid or over-budget strict ESM inputs."]
pub fn regexp_intrinsic_equivalence(
    sources: [&str; 2],
) -> Result<Option<RegExpEquivalence>, String> {
    let [a, b] = sources;
    let keep = |x: &u8| *x != b'u';
    if a == b || !a.bytes().filter(keep).eq(b.bytes().filter(keep)) {
        return Ok(None);
    }
    parse_bounded(sources, SourceType::mjs(), false, 8192, true, |modules| {
        Ok(compare(
            sources,
            modules.map(|(_, s)| receivers(s, false)),
            Policy::Direct,
        ))
    })
}

#[doc = "Requires primitive string receivers, standard String and `RegExp` intrinsics including species, and no legacy statics or source reflection.
# Errors
Rejects invalid or over-budget strict ESM inputs."]
pub fn string_intrinsic_equivalence(
    sources: [&str; 2],
) -> Result<Option<RegExpEquivalence>, String> {
    strings(sources, Policy::Strings)
}

#[doc = "As for `string_intrinsic_equivalence` with Unicode 17.0.0 case conversion and folding tables.\n# Errors\nRejects invalid or over-budget strict ESM inputs."]
pub fn unicode17_intrinsic_equivalence(
    sources: [&str; 2],
) -> Result<Option<RegExpEquivalence>, String> {
    strings(sources, Policy::Unicode17)
}

fn strings(sources: [&str; 2], policy: Policy) -> Result<Option<RegExpEquivalence>, String> {
    let [a, b] = sources;
    let keep = |x: &u8| !matches!(*x, b'u' | b',');
    let letter_pair = (a.contains(LEGACY_LETTERS) && b.contains(EXPLICIT_LETTERS))
        || (b.contains(LEGACY_LETTERS) && a.contains(EXPLICIT_LETTERS));
    if a == b || (!letter_pair && !a.bytes().filter(keep).eq(b.bytes().filter(keep))) {
        return Ok(None);
    }
    bindings::with_binding_identity(
        sources,
        |text, modules| compare(text, modules.map(|s| receivers(s, true)), policy),
        |proof, positions| proof.binding_commas = Some(positions),
    )
}
