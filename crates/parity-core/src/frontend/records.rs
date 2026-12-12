use super::{Context, Env, Intrinsics, Language, Lowered, StaticMemberExpression, parse};
use crate::{BinaryOp, Domain, Expr, UnaryOp, Value};
use oxc_ast::ast::Expression;
use serde::Serialize;
use std::collections::BTreeSet;

/// Identity of a static property chain, independent of parameter names.
#[derive(Clone, Debug, PartialEq, Eq, PartialOrd, Ord, Serialize)]
pub struct Path {
    /// Zero-based parameter position.
    pub parameter: usize,
    /// Decoded static keys in access order.
    pub fields: Vec<String>,
}

impl Path {
    fn root(parameter: usize) -> Self {
        Self {
            parameter,
            fields: Vec::new(),
        }
    }

    fn prefixes(&self) -> impl Iterator<Item = Self> + '_ {
        (0..self.fields.len()).map(|i| Self {
            parameter: self.parameter,
            fields: self.fields[..i].to_vec(),
        })
    }
}

/// A scalar solver variable shared across both sides of a comparison.
#[derive(Debug, Serialize)]
pub struct Slot {
    /// Position and field path.
    pub path: Path,
    /// True for an optional record's existence bit, false for a scalar value.
    pub presence: bool,
    /// Runtime range of the projected variable.
    pub domain: Domain,
}

/// Baseline record contract and deterministic shared projection.
#[derive(Debug, Serialize)]
pub struct Layout {
    arity: usize,
    records: BTreeSet<Path>,
    #[serde(skip_serializing_if = "BTreeSet::is_empty")]
    arrays: BTreeSet<Path>,
    slots: Vec<Slot>,
}

#[derive(Clone)]
struct Read {
    path: Path,
    optional: Vec<bool>,
}

#[derive(Default)]
pub(super) struct Reads {
    paths: Vec<Read>,
    guarded: BTreeSet<Path>,
    known: Facts,
    eager: Vec<(Expr, Facts)>,
}

fn undefined_test(expr: &Expr) -> Option<(usize, bool)> {
    let Expr::Binary(op @ (BinaryOp::StrictEqual | BinaryOp::StrictUnequal), left, right) = expr
    else {
        return None;
    };
    match (&**left, &**right) {
        (Expr::Input(i), Expr::Literal(Value::Undefined))
        | (Expr::Literal(Value::Undefined), Expr::Input(i)) => {
            Some((*i, *op == BinaryOp::StrictUnequal))
        }
        _ => None,
    }
}

impl Reads {
    pub(super) fn new(arity: usize) -> Self {
        Self {
            paths: (0..arity)
                .map(|parameter| Read {
                    path: Path::root(parameter),
                    optional: Vec::new(),
                })
                .collect(),
            ..Self::default()
        }
    }
    fn facts(&self, test: &Expr, truth: bool, known: &mut Facts) {
        if let Some((i, positive)) = undefined_test(test) {
            if truth == positive {
                known.insert(self.paths[i].path.clone());
            }
        } else {
            match test {
                Expr::Unary(UnaryOp::Not, x) => self.facts(x, !truth, known),
                Expr::Input(i) if truth => {
                    known.insert(self.paths[*i].path.clone());
                }
                Expr::Binary(BinaryOp::And, a, b) if truth => {
                    self.facts(a, true, known);
                    self.facts(b, true, known);
                }
                Expr::Binary(BinaryOp::Or, a, b) if !truth => {
                    self.facts(a, false, known);
                    self.facts(b, false, known);
                }
                _ => (),
            }
        }
    }

    fn branch(&self, test: &Expr, truth: bool, known: &Facts) -> Facts {
        let mut facts = known.clone();
        self.facts(test, truth, &mut facts);
        facts
    }

    pub(super) fn retain(&mut self, value: &Expr) {
        self.eager.push((value.clone(), self.known.clone()));
    }
    pub(super) fn len(&self) -> usize {
        self.paths.len()
    }
    pub(super) fn condition(&mut self, test: &Expr) {
        if let Expr::Input(index) = test {
            self.guarded.insert(self.paths[*index].path.clone());
        }
    }
    pub(super) fn observe(&mut self, value: &Expr) {
        match value {
            Expr::Unary(UnaryOp::Not, test)
            | Expr::Select(test, _, _)
            | Expr::Binary(BinaryOp::And, test, _) => self.condition(test),
            _ => (),
        }
        if let Some((index, _)) = undefined_test(value) {
            self.guarded.insert(self.paths[index].path.clone());
        }
    }
}

impl Context<'_> {
    pub(super) fn guarded<T>(
        &self,
        test: &Expr,
        truth: bool,
        branch: impl FnOnce() -> Result<T, String>,
    ) -> Result<T, String> {
        if !self.records {
            return branch();
        }
        let saved = {
            let reads = &mut self.state.borrow_mut().reads;
            let facts = reads.branch(test, truth, &reads.known);
            std::mem::replace(&mut reads.known, facts)
        };
        let result = branch();
        self.state.borrow_mut().reads.known = saved;
        result
    }

    pub(super) fn field(
        &self,
        member: &StaticMemberExpression<'_>,
        env: &Env,
    ) -> Result<Expr, String> {
        self.read_path(
            &member.object,
            member.property.name.to_string(),
            member.optional,
            env,
        )
    }

    pub(super) fn index(
        &self,
        member: &oxc_ast::ast::ComputedMemberExpression<'_>,
        env: &Env,
    ) -> Result<Expr, String> {
        let Expression::NumericLiteral(index) = &member.expression else {
            return Err("expected a constant numeric array index".into());
        };
        if index.value.fract() != 0.0 || !(0.0..=65535.0).contains(&index.value) {
            return Err("array index must be an integer in 0..65535".into());
        }
        self.read_path(
            &member.object,
            index.value.to_string(),
            member.optional,
            env,
        )
    }

    fn read_path(
        &self,
        mut base: &Expression<'_>,
        key: String,
        optional: bool,
        env: &Env,
    ) -> Result<Expr, String> {
        let mut chain = vec![(key, optional)];
        while let Expression::StaticMemberExpression(parent) = base {
            chain.push((parent.property.name.to_string(), parent.optional));
            base = &parent.object;
        }
        let Expression::Identifier(id) = base else {
            return Err("expected a direct record path".into());
        };
        let Some(Expr::Input(i)) = env.get(id.name.as_str()).map(|b| &b.expression) else {
            return Err("expected a record parameter or alias".into());
        };
        let mut state = self.state.borrow_mut();
        let mut read = state.reads.paths[*i].clone();
        if read.optional.contains(&true) {
            return Err("cannot extend an optional chain through an alias".into());
        }
        if read.path.fields.len() + chain.len() > 8 {
            return Err("record path exceeds eight keys".into());
        }
        for (key, optional) in chain.into_iter().rev() {
            if key.len() > 64 {
                return Err("record key exceeds 64 bytes".into());
            }
            read.path.fields.push(key);
            read.optional.push(optional);
        }
        let index = state.reads.len();
        state.reads.paths.push(read);
        Ok(Expr::Input(index))
    }
}

/// Lower both declarations against the immutable shape observed in the baseline.
/// Scalar fields range over the full primitive input domain, including undefined.
///
/// # Errors
/// Rejects new record preconditions, possible unguarded reads and oversized projections.
pub fn lower_records(
    sources: [&str; 2],
    languages: [Language; 2],
    name: Option<&str>,
    intrinsics: Intrinsics,
) -> Result<([Lowered; 2], Layout), String> {
    let left = parse(sources[0], languages[0], name, intrinsics, true)
        .map_err(|e| format!("original: {e}"))?;
    let right = parse(sources[1], languages[1], name, intrinsics, true)
        .map_err(|e| format!("candidate: {e}"))?;
    if left.arity != right.arity {
        return Err("matching source arities required".into());
    }
    let layout = Layout::new(left.arity, &left.state.reads, &right.state.reads)?;
    let a = left
        .finish(Some(&layout))
        .map_err(|e| format!("original: {e}"))?;
    let b = right
        .finish(Some(&layout))
        .map_err(|e| format!("candidate: {e}"))?;
    Ok(([a, b], layout))
}

impl Layout {
    pub(super) fn new(arity: usize, left: &Reads, right: &Reads) -> Result<Self, String> {
        let mut records = BTreeSet::new();
        let mut arrays = BTreeSet::new();
        let mut optional = left.guarded.clone();
        for read in &left.paths {
            for (path, maybe) in read.path.prefixes().zip(&read.optional) {
                if *maybe {
                    optional.insert(path.clone());
                }
                if read.path.fields[path.fields.len()].parse::<u16>().is_ok() {
                    arrays.insert(path.clone());
                }
                records.insert(path);
            }
        }
        if records.is_empty() {
            return Err("original has no record inputs".into());
        }
        if right
            .paths
            .iter()
            .any(|read| read.path.prefixes().any(|p| !records.contains(&p)))
        {
            return Err("candidate requires a record outside the original shape".into());
        }
        for read in left.paths.iter().chain(&right.paths) {
            for (parent, key) in read.path.prefixes().zip(&read.path.fields) {
                let indexed = key.parse::<u16>().is_ok();
                if indexed != arrays.contains(&parent) || (indexed && records.contains(&read.path))
                {
                    return Err("array inputs permit only constant indices with primitive elements and cannot replace records".into());
                }
            }
        }
        let paths: BTreeSet<_> = left
            .paths
            .iter()
            .chain(&right.paths)
            .map(|r| r.path.clone())
            .chain(records.iter().cloned())
            .collect();
        let mut slots = Vec::new();
        for path in paths {
            let presence = records.contains(&path);
            if !presence || optional.contains(&path) {
                slots.push(Slot {
                    path,
                    presence,
                    domain: if presence {
                        Domain::Boolean
                    } else {
                        Domain::Modeled
                    },
                });
            }
        }
        if slots.len() > 4 {
            return Err("record projection exceeds four scalar or presence slots".into());
        }
        Ok(Self {
            arity,
            records,
            arrays,
            slots,
        })
    }

    /// Source argument count before projection.
    #[must_use]
    pub const fn arity(&self) -> usize {
        self.arity
    }

    /// Positional arguments to the two lowered scalar functions.
    #[must_use]
    pub fn slots(&self) -> &[Slot] {
        &self.slots
    }

    /// All paths required to be records when present.
    #[must_use]
    pub const fn records(&self) -> &BTreeSet<Path> {
        &self.records
    }

    /// Record paths which must be frozen arrays with a null prototype.
    #[must_use]
    pub const fn arrays(&self) -> &BTreeSet<Path> {
        &self.arrays
    }

    /// Index of an optional record's existence variable, if any.
    #[must_use]
    pub fn presence(&self, path: &Path) -> Option<usize> {
        self.slots
            .iter()
            .position(|s| s.presence && s.path == *path)
    }

    pub(super) fn project(&self, result: &Expr, reads: &Reads) -> Result<Expr, String> {
        let projection = Projection {
            layout: self,
            reads,
        };
        for (eager, known) in &reads.eager {
            projection.rewrite(eager, known, true)?;
        }
        projection.rewrite(result, &BTreeSet::new(), false)
    }
}

struct Projection<'a> {
    layout: &'a Layout,
    reads: &'a Reads,
}

type Facts = BTreeSet<Path>;

impl Projection<'_> {
    fn project_read(&self, i: usize, known: &Facts, allow_record: bool) -> Result<Expr, String> {
        let read = &self.reads.paths[i];
        let path = &read.path;
        let mut value = if self.layout.records.contains(path) {
            if !allow_record {
                return Err("record identity, coercion or record-valued result unsupported".into());
            }
            self.layout
                .presence(path)
                .map_or(Expr::Literal(Value::Boolean(true)), |slot| {
                    guard(slot, Expr::Literal(Value::Boolean(true)))
                })
        } else {
            Expr::Input(
                self.layout
                    .slots
                    .iter()
                    .position(|s| s.path == *path)
                    .ok_or("unknown scalar path")?,
            )
        };
        for (parent, optional) in path.prefixes().zip(&read.optional) {
            if let Some(slot) = self.layout.presence(&parent) {
                if !optional && !known.contains(&parent) {
                    return Err(format!(
                        "possibly absent record at {parent:?} requires a guard or optional chain"
                    ));
                }
                value = guard(slot, value);
            }
        }
        Ok(value)
    }

    fn rewrite(&self, expr: &Expr, known: &Facts, allow_record: bool) -> Result<Expr, String> {
        let child = |expr, context, allow| self.rewrite(expr, context, allow).map(Box::new);
        Ok(match expr {
            Expr::Literal(v) => Expr::Literal(*v),
            Expr::Input(i) => return self.project_read(*i, known, allow_record),
            Expr::Unary(op, x) => Expr::Unary(*op, child(x, known, *op == UnaryOp::Not)?),
            Expr::Binary(op, a, b) => {
                let check = undefined_test(expr).is_some();
                let left = child(a, known, check || *op == BinaryOp::And)?;
                let right = match op {
                    BinaryOp::And => child(b, &self.reads.branch(a, true, known), false)?,
                    BinaryOp::Or => child(b, &self.reads.branch(a, false, known), false)?,
                    _ => child(b, known, check)?,
                };
                Expr::Binary(*op, left, right)
            }
            Expr::Select(test, yes, no) => Expr::Select(
                child(test, known, true)?,
                child(yes, &self.reads.branch(test, true, known), false)?,
                child(no, &self.reads.branch(test, false, known), false)?,
            ),
        })
    }
}

fn guard(slot: usize, value: Expr) -> Expr {
    Expr::Select(
        Box::new(Expr::Input(slot)),
        Box::new(value),
        Box::new(Expr::Literal(Value::Undefined)),
    )
}
