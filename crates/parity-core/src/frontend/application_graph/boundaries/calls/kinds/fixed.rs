use super::{BTreeMap, Evaluation, Kind, Term, UNKNOWN, values::Values};
use std::collections::BTreeSet;

#[derive(Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
enum Cell<'a> {
    Binding(&'a str, u32),
    Return(&'a str, u32),
    Method(&'a str, u32),
    Field(&'a str, u32, &'a str),
    ReturnField(&'a str, u32, &'a str),
}

enum Expr<'a> {
    Data(Kind),
    Length(Box<Self>),
    Primitive(&'a str, Box<Self>),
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
    fn apply(&self, facts: &BTreeMap<Cell<'_>, Values>) -> Values {
        match self {
            Self::Data(k) => Values::one(k),
            Self::Length(input) => input.apply(facts).map_kind(|k| match k {
                "array" | "string" => "number",
                _ => UNKNOWN,
            }),
            Self::Primitive(name, input) => input
                .apply(facts)
                .map_kind(|k| super::operations::primitive(k, name).unwrap_or(UNKNOWN)),
            Self::Read(cell) => facts.get(cell).copied().unwrap_or(Values::BOTTOM),
            Self::Binary(op, pair) => pair.0.apply(facts).apply(op, pair.1.apply(facts)),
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

    fn solve(self, root: Cell<'a>, budget: &mut usize) -> Result<super::Domain, String> {
        let mut facts = BTreeMap::new();
        let mut queue = self.rules.keys().copied().collect::<BTreeSet<_>>();
        while let Some(node) = queue.pop_first() {
            let prior = facts.get(&node).copied().unwrap_or(Values::BOTTOM);
            let mut value = prior;
            for expr in &self.rules[&node] {
                *budget = budget
                    .checked_sub(1)
                    .ok_or("call graph propagation budget exceeded")?;
                value = value.join(expr.apply(&facts));
                if value == Values::Top {
                    return Ok(super::Domain::default());
                }
            }
            if prior != value {
                facts.insert(node, value);
                if let Some(users) = self.users.get(&node) {
                    queue.extend(users);
                }
            }
        }
        if facts.len() != self.rules.len() {
            return Ok(super::Domain::default());
        }
        Ok(facts[&root].domain())
    }
}

impl<'g> Evaluation<'g> {
    fn equation<'a>(
        &mut self,
        path: &'a str,
        t: &'a Term,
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
            Term::FreshRecord(..) | Term::PartialRecord(..) | Term::Factory(_) => {
                Expr::Data("record")
            }
            Term::Global(span, k)
                if m.profile.is_some_and(|p| p.standard_globals)
                    && self.record(path, *span, "global")? =>
            {
                Expr::Data(k)
            }
            Term::Local(_, kind) if *kind != "function" => Expr::Data(kind),
            Term::Guard(span, kind) if self.record(path, *span, "guard")? => Expr::Data(kind),
            Term::Browser(span, kind)
                if m.profile.is_some_and(|p| p.browser_globals)
                    && self.record(path, *span, "browser")? =>
            {
                Expr::Data(kind)
            }
            Term::Metadata(_, receiver, "length") => Expr::Length(Box::new(self.equation(
                path,
                receiver,
                user,
                g,
                depth + 1,
            )?)),
            Term::Read(slot, key) => g.read(user, Cell::Field(path, *slot, key)),
            Term::Projection(object, key) => {
                self.field_equation(path, object, key, user, g, depth + 1)?
            }
            Term::Reference(id) | Term::Restricted(_, id, _) => {
                g.read(user, Cell::Binding(path, *id))
            }
            Term::Call(slot, _) if let Some((owner, id)) = self.callee(path, *slot, depth)? => {
                g.read(user, Cell::Return(owner, id))
            }
            Term::Method(method)
                if let Some(id) = m.defs.closed.targets.get(&method.span)
                    && self.record(path, method.span, "binding")? =>
            {
                g.read(user, Cell::Method(path, *id))
            }
            Term::Method(method)
                if m.profile.is_some_and(|p| p.standard_globals)
                    && self.record(path, method.span, "global")? =>
            {
                Expr::Primitive(
                    &method.name,
                    Box::new(self.equation(path, &method.receiver, user, g, depth + 1)?),
                )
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

    fn field_equation<'a>(
        &mut self,
        path: &'a str,
        term: &'a Term,
        key: &'a str,
        user: Cell<'a>,
        graph: &mut Graph<'a>,
        depth: u8,
    ) -> Result<Expr<'a>, String>
    where
        'g: 'a,
    {
        if depth >= 16
            || self.remaining == 0
            || !self.sites.modules[path]
                .profile
                .is_some_and(|p| p.policy.immutable_data && p.standard_collections)
        {
            return Ok(Expr::Data(UNKNOWN));
        }
        self.remaining -= 1;
        *self.budget = self
            .budget
            .checked_sub(1)
            .ok_or("field expansion budget exceeded")?;
        Ok(match term {
            Term::FreshRecord(at, fields) | Term::PartialRecord(at, fields)
                if key != "__proto__"
                    && let Some((prop, value)) = fields.get(key)
                    && self.record(path, *at, "allocation")?
                    && self.record(path, *prop, "field")? =>
            {
                self.equation(path, value, user, graph, depth + 1)?
            }
            Term::Call(slot, _) if let Some((owner, id)) = self.callee(path, *slot, depth)? => {
                graph.read(user, Cell::ReturnField(owner, id, key))
            }
            Term::Operator("join", pair) => Expr::Binary(
                "join",
                Box::new((
                    self.field_equation(path, &pair.0, key, user, graph, depth + 1)?,
                    self.field_equation(path, &pair.1, key, user, graph, depth + 1)?,
                )),
            ),
            _ => Expr::Data(UNKNOWN),
        })
    }

    fn source_equation<'a>(
        &mut self,
        path: &'a str,
        term: &'a Term,
        user: Cell<'a>,
        graph: &mut Graph<'a>,
    ) -> Result<Expr<'a>, String>
    where
        'g: 'a,
    {
        if let Cell::Field(_, _, key) | Cell::ReturnField(_, _, key) = user {
            self.field_equation(path, term, key, user, graph, 0)
        } else {
            self.equation(path, term, user, graph, 0)
        }
    }

    fn prop_rules<'a>(
        &mut self,
        path: &'a str,
        component: u32,
        key: &str,
        cell: Cell<'a>,
        graph: &mut Graph<'a>,
    ) -> Result<Vec<Expr<'a>>, String>
    where
        'g: 'a,
    {
        let Some((callers, rule)) = self.sites.modules[path].prop_inputs(component) else {
            return Ok(vec![]);
        };
        let mut rules = vec![];
        for (caller, site) in callers {
            let Some((at, value)) = self.sites.modules[caller]
                .defs
                .configs
                .get(site)
                .and_then(|config| config.get(key))
            else {
                return Ok(vec![]);
            };
            if self.index[caller]
                .barriers
                .contains("noncanonical_jsx_runtime")
                || !self.record(caller, *at, rule)?
            {
                return Ok(vec![]);
            }
            rules.push(self.source_equation(caller, value, cell, graph)?);
        }
        Ok(rules)
    }

    fn expand<'a>(&mut self, root: Cell<'a>) -> Result<super::Domain, String>
    where
        'g: 'a,
    {
        let mut graph = Graph::default();
        graph.pending.insert(root);
        while let Some(cell) = graph.pending.pop_first() {
            if graph.rules.len() >= 32 || self.remaining == 0 {
                return Ok(super::Domain::default());
            }
            let (Cell::Binding(path, slot)
            | Cell::Return(path, slot)
            | Cell::Method(path, slot)
            | Cell::Field(path, slot, _)
            | Cell::ReturnField(path, slot, _)) = cell;
            let m = &self.sites.modules[path];
            let defs = &m.defs;
            graph.rules.insert(cell, vec![]);
            let mut rules = vec![];
            match cell {
                Cell::Method(..) | Cell::Return(..) | Cell::ReturnField(..) => {
                    let Some((span, exits)) = m.node_exits(slot, matches!(cell, Cell::Method(..)))
                    else {
                        return Ok(super::Domain::default());
                    };
                    if !self.record(path, span, "return")? {
                        return Ok(super::Domain::default());
                    }
                    for t in exits {
                        rules.push(self.source_equation(path, t, cell, &mut graph)?);
                    }
                }
                Cell::Binding(..) if let Some((component, key)) = defs.props.get(&slot) => {
                    rules = self.prop_rules(path, *component, key, cell, &mut graph)?;
                }
                Cell::Binding(..) | Cell::Field(..) => {
                    if defs.defaults.contains_key(&slot)
                        || matches!(cell, Cell::Field(..)) && !m.field_source(slot)
                    {
                        return Ok(super::Domain::default());
                    }
                    if matches!(cell, Cell::Binding(..))
                        && let Some(&(at, kind)) = defs.established.get(&slot)
                        && self.record(path, at, "state")?
                    {
                        rules.push(Expr::Data(kind));
                    } else if let Some((owner, index, parts)) = defs.flow.formals.get(&slot)
                        && parts.is_empty()
                        && let Some(calls) = defs.flow.callers.get(owner)
                    {
                        for (span, args) in calls {
                            if !self.record(path, *span, "argument")? {
                                return Ok(super::Domain::default());
                            }
                            rules.push(if let Some(t) = args.get(*index) {
                                self.source_equation(path, t, cell, &mut graph)?
                            } else {
                                Expr::Data("undefined")
                            });
                        }
                    } else if let Some((owner, index, parts)) = defs.flow.formals.get(&slot)
                        && parts.is_empty()
                        && let Some(sources) = defs.application.incoming.get(owner)
                    {
                        if !self.record(path, m.functions[owner].0, "application_argument")? {
                            return Ok(super::Domain::default());
                        }
                        for (caller, key) in sources {
                            for (at, args) in &self.sites.modules[caller].defs.application.uses[key]
                            {
                                if !self.record(caller, *at, "application_argument")? {
                                    return Ok(super::Domain::default());
                                }
                                rules.push(if let Some(t) = args.get(*index) {
                                    self.source_equation(caller, t, cell, &mut graph)?
                                } else {
                                    Expr::Data("undefined")
                                });
                            }
                        }
                    } else if let Some((writes, rule)) = defs.local_sources(slot) {
                        for (at, t) in writes {
                            if !self.record(path, *at, rule)? {
                                return Ok(super::Domain::default());
                            }
                            rules.push(self.source_equation(path, t, cell, &mut graph)?);
                        }
                    } else if let Some((at, expr)) = defs.constants.get(&slot)
                        && self.record(path, *at, "binding")?
                    {
                        rules.push(self.source_equation(path, expr, cell, &mut graph)?);
                    } else {
                        return Ok(super::Domain::default());
                    }
                }
            }
            if rules.is_empty() {
                return Ok(super::Domain::default());
            }
            graph.rules.insert(cell, rules);
        }
        graph.solve(root, self.budget)
    }

    pub(super) fn method_result(
        &mut self,
        path: &str,
        span: super::Range,
    ) -> Result<super::Domain, String> {
        if let Some(id) = self.sites.modules[path].defs.closed.targets.get(&span)
            && self.record(path, span, "binding")?
        {
            return self.expand(Cell::Method(path, *id));
        }
        Ok(super::Domain::default())
    }

    pub(super) fn invariant(&mut self, path: &str, id: u32, output: bool) -> Result<Kind, String> {
        self.query_graph(if output {
            Cell::Return(path, id)
        } else {
            Cell::Binding(path, id)
        })
    }

    pub(super) fn field_invariant(
        &mut self,
        path: &str,
        id: u32,
        key: &str,
    ) -> Result<Kind, String> {
        self.query_graph(Cell::Field(path, id, key))
    }

    fn query_graph(&mut self, root: Cell<'_>) -> Result<Kind, String> {
        let start = self.trace.len();
        let saved = self.remaining;
        self.remaining = saved.min(80);
        let k = self.expand(root)?.only().unwrap_or(UNKNOWN);
        if k == UNKNOWN {
            self.trace.truncate(start);
            self.remaining = saved;
        } else {
            self.remaining += saved.saturating_sub(80);
        }
        Ok(k)
    }
}

impl super::Definitions {
    fn local_sources(&self, slot: u32) -> Option<(&[(super::Range, Term)], Kind)> {
        if self.closed.parameters.contains(&slot) {
            return Some((self.inputs.get(&slot)?, "argument"));
        }
        Some((self.closed.locals.get(&slot)?, "binding"))
    }
}

impl super::Bindings {
    fn node_exits(&self, slot: u32, method: bool) -> Option<(super::Range, &[Term])> {
        if method {
            let (span, exits) = self.defs.closed.results.get(&slot)?;
            return Some((*span, exits));
        }
        let summary = self.defs.functions.get(&slot)?;
        (!summary.asynchronous).then_some((self.functions[&slot].0, &summary.exits))
    }

    fn field_source(&self, slot: u32) -> bool {
        let d = &self.defs;
        self.profile
            .is_some_and(|p| p.policy.immutable_data && p.standard_collections)
            && !self.effects.exports.contains(&slot)
            && !d.rows.escaped.contains(&slot)
            && !d.rows.written.contains(&slot)
            && !d.flow.receivers.contains_key(&slot)
            && d.local_sources(slot).is_none()
            && d.flow.formals.get(&slot).is_none_or(|(owner, _, _)| {
                let at = self.functions[owner].0;
                self.effects.arguments.range(at[0]..at[1]).next().is_none()
            })
    }
}
