use super::{BTreeMap, Evaluation, Kind, Term, UNKNOWN, state};
use std::collections::BTreeSet;

#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
enum Cell<'a> {
    Binding(&'a str, u32),
    Return(&'a str, u32),
}

enum Expr<'a> {
    Data(Kind),
    Read(Cell<'a>),
    Binary(Kind, Box<(Self, Self)>),
}

#[derive(Default)]
struct Graph<'a> {
    rules: BTreeMap<Cell<'a>, Vec<Expr<'a>>>,
    users: BTreeMap<Cell<'a>, BTreeSet<Cell<'a>>>,
    pending: BTreeSet<Cell<'a>>,
}

impl Expr<'_> {
    fn apply(&self, facts: &BTreeMap<Cell<'_>, Kind>) -> Option<Kind> {
        match self {
            Self::Data(k) => Some(k),
            Self::Read(cell) => facts.get(cell).copied(),
            Self::Binary(op, pair) => {
                let (a, b) = (pair.0.apply(facts), pair.1.apply(facts));
                if *op == "join" && (a.is_none() || b.is_none()) {
                    return a.or(b);
                }
                let (a, b) = (a?, b?);
                if a == UNKNOWN || b == UNKNOWN {
                    return Some(UNKNOWN);
                }
                Some(match *op {
                    "join" | "||" | "&&" if a == b => a,
                    "??" if matches!(a, "undefined" | "null") => b,
                    "??" => a,
                    "||" if matches!(a, "undefined" | "null") => b,
                    "&&" if matches!(a, "undefined" | "null") => a,
                    _ => state::binary(op, a, b),
                })
            }
        }
    }
}

impl<'a> Graph<'a> {
    fn read(&mut self, user: Cell<'a>, dep: Cell<'a>) -> Expr<'a> {
        self.users.entry(dep).or_default().insert(user);
        if !self.rules.contains_key(&dep) {
            self.pending.insert(dep);
        }
        Expr::Read(dep)
    }

    fn solve(self, root: Cell<'a>, budget: &mut usize) -> Result<Kind, String> {
        let mut facts = BTreeMap::new();
        let mut queue = self.rules.keys().copied().collect::<BTreeSet<_>>();
        while let Some(node) = queue.pop_first() {
            let mut value = None;
            for expr in &self.rules[&node] {
                *budget = budget
                    .checked_sub(1)
                    .ok_or("call graph propagation budget exceeded")?;
                if let Some(next) = expr.apply(&facts) {
                    if next == UNKNOWN || value.is_some_and(|k| k != next) {
                        return Ok(UNKNOWN);
                    }
                    value = Some(next);
                }
            }
            if let Some(k) = value {
                if let Some(old) = facts.insert(node, k) {
                    if old != k {
                        return Ok(UNKNOWN);
                    }
                } else if let Some(users) = self.users.get(&node) {
                    queue.extend(users);
                }
            }
        }
        if facts.len() != self.rules.len() {
            return Ok(UNKNOWN);
        }
        Ok(facts[&root])
    }
}

impl<'g> Evaluation<'g> {
    fn equation<'a>(
        &mut self,
        path: &'a str,
        t: &Term,
        user: Cell<'a>,
        g: &mut Graph<'a>,
        depth: u8,
    ) -> Result<Expr<'a>, String>
    where
        'g: 'a,
    {
        if depth >= 16 || self.remaining == 0 {
            return Ok(Expr::Data(UNKNOWN));
        }
        self.remaining -= 1;
        *self.budget = self
            .budget
            .checked_sub(1)
            .ok_or("call graph expansion budget exceeded")?;
        let m = &self.sites.modules[path];
        Ok(match t {
            Term::Value(k) if *k != "function" => Expr::Data(k),
            Term::Text(_) => Expr::Data("string"),
            Term::FreshArray(..) => Expr::Data("array"),
            Term::FreshRecord(..) | Term::Factory(_) => Expr::Data("record"),
            Term::Global(span, k)
                if m.profile.is_some_and(|p| p.standard_globals)
                    && self.record(path, *span, "global")? =>
            {
                Expr::Data(k)
            }
            Term::Reference(id) | Term::Restricted(_, id, _) => {
                g.read(user, Cell::Binding(path, *id))
            }
            Term::Call(slot, _) if let Some((owner, id)) = self.callee(path, *slot, depth)? => {
                g.read(user, Cell::Return(owner, id))
            }
            Term::Operator(op, pair) => Expr::Binary(
                op,
                Box::new((
                    self.equation(path, &pair.0, user, g, depth + 1)?,
                    self.equation(path, &pair.1, user, g, depth + 1)?,
                )),
            ),
            _ => Expr::Data(UNKNOWN),
        })
    }

    fn expand<'a>(&mut self, root: Cell<'a>) -> Result<Kind, String>
    where
        'g: 'a,
    {
        let mut graph = Graph::default();
        graph.pending.insert(root);
        while let Some(cell) = graph.pending.pop_first() {
            if graph.rules.len() >= 32 || self.remaining == 0 {
                return Ok(UNKNOWN);
            }
            let (Cell::Binding(path, slot) | Cell::Return(path, slot)) = cell;
            let m = &self.sites.modules[path];
            let defs = &m.defs;
            graph.rules.insert(cell, vec![]);
            let mut rules = vec![];
            match cell {
                Cell::Return(..) => {
                    let Some(s) = defs.functions.get(&slot) else {
                        return Ok(UNKNOWN);
                    };
                    if s.asynchronous || !self.record(path, m.functions[&slot].0, "return")? {
                        return Ok(UNKNOWN);
                    }
                    for t in &s.exits {
                        rules.push(self.equation(path, t, cell, &mut graph, 0)?);
                    }
                }
                Cell::Binding(..) => {
                    if let Some((owner, index, parts)) = defs.flow.formals.get(&slot)
                        && parts.is_empty()
                        && let Some(calls) = defs.flow.callers.get(owner)
                    {
                        for (span, args) in calls {
                            if !self.record(path, *span, "argument")? {
                                return Ok(UNKNOWN);
                            }
                            rules.push(if let Some(t) = args.get(*index) {
                                self.equation(path, t, cell, &mut graph, 0)?
                            } else {
                                Expr::Data("undefined")
                            });
                        }
                    } else if let Some((owner, index, parts)) = defs.flow.formals.get(&slot)
                        && parts.is_empty()
                        && let Some(sources) = defs.application.incoming.get(owner)
                    {
                        if !self.record(path, m.functions[owner].0, "application_argument")? {
                            return Ok(UNKNOWN);
                        }
                        for (caller, key) in sources {
                            for (at, args) in &self.sites.modules[caller].defs.application.uses[key]
                            {
                                if !self.record(caller, *at, "application_argument")? {
                                    return Ok(UNKNOWN);
                                }
                                rules.push(if let Some(t) = args.get(*index) {
                                    self.equation(caller, t, cell, &mut graph, 0)?
                                } else {
                                    Expr::Data("undefined")
                                });
                            }
                        }
                    } else if let Some((at, expr)) = defs.constants.get(&slot)
                        && self.record(path, *at, "binding")?
                    {
                        rules.push(self.equation(path, expr, cell, &mut graph, 0)?);
                    } else {
                        return Ok(UNKNOWN);
                    }
                }
            }
            if rules.is_empty() {
                return Ok(UNKNOWN);
            }
            graph.rules.insert(cell, rules);
        }
        graph.solve(root, self.budget)
    }

    pub(super) fn invariant(&mut self, path: &str, id: u32, output: bool) -> Result<Kind, String> {
        let start = self.trace.len();
        let saved = self.remaining;
        self.remaining = saved.min(80);
        let k = self.expand(if output {
            Cell::Return(path, id)
        } else {
            Cell::Binding(path, id)
        })?;
        if k == UNKNOWN {
            self.trace.truncate(start);
            self.remaining = saved;
        } else {
            self.remaining += saved.saturating_sub(80);
        }
        Ok(k)
    }
}
