use super::{Domain, Kind, UNKNOWN, state};

#[derive(Clone, Copy, PartialEq, Eq)]
pub(super) enum Values {
    Set([Kind; 6], usize),
    Top,
}

impl Values {
    pub(super) const BOTTOM: Self = Self::Set([""; 6], 0);

    pub(super) fn one(k: Kind) -> Self {
        Self::BOTTOM.add(k)
    }

    fn add(self, k: Kind) -> Self {
        let Self::Set(mut kinds, len) = self else {
            return Self::Top;
        };
        if matches!(k, UNKNOWN | "function") {
            return Self::Top;
        }
        if kinds[..len].contains(&k) {
            return self;
        }
        if len == kinds.len() {
            return Self::Top;
        }
        kinds[len] = k;
        Self::Set(kinds, len + 1)
    }

    pub(super) fn map_kind(self, f: impl Fn(Kind) -> Kind) -> Self {
        let Self::Set(items, n) = self else {
            return Self::Top;
        };
        items[..n]
            .iter()
            .fold(Self::BOTTOM, |out, &k| out.add(f(k)))
    }

    pub(super) fn join(self, other: Self) -> Self {
        match other {
            Self::Top => Self::Top,
            Self::Set(items, n) => items[..n].iter().fold(self, |v, k| v.add(k)),
        }
    }

    pub(super) fn domain(self) -> Domain {
        let Self::Set(items, n) = self else {
            return Domain::default();
        };
        items[..n]
            .iter()
            .map(|k| Domain::single(k))
            .reduce(Domain::union)
            .unwrap_or_default()
    }

    pub(super) fn from_domain(d: Domain) -> Self {
        if !d.known() {
            return Self::Top;
        }
        d.payload
            .into_iter()
            .chain(d.empty)
            .fold(Self::BOTTOM, Self::add)
    }

    pub(super) fn without(self, which: Kind) -> Self {
        let Self::Set(items, n) = self else {
            return Self::Top;
        };
        items[..n]
            .iter()
            .copied()
            .filter(|&k| k != which && !(which == "both" && matches!(k, "null" | "undefined")))
            .fold(Self::BOTTOM, Self::add)
    }

    pub(super) fn apply(self, op: Kind, other: Self) -> Self {
        if op == "join" {
            return self.join(other);
        }
        let Self::Set(items, n) = self else {
            return Self::Top;
        };
        let mut result = Self::BOTTOM;
        for &k in &items[..n] {
            let empty = matches!(k, "null" | "undefined");
            let truthy = matches!(
                k,
                "array" | "typed_array" | "record" | "map" | "set" | "promise" | "regexp" | "date"
            );
            result = result.join(match op {
                "??" | "||" if empty => other,
                "??" => Self::one(k),
                "||" if truthy => Self::one(k),
                "&&" if empty => Self::one(k),
                "&&" if truthy => other,
                "||" | "&&" => other.add(k),
                "numeric" if k == "bigint" => Self::one(k),
                "numeric" if empty || matches!(k, "boolean" | "number" | "string") => {
                    Self::one("number")
                }
                _ => match other {
                    Self::Top => Self::Top,
                    Self::Set(right, len) => right[..len]
                        .iter()
                        .fold(Self::BOTTOM, |v, r| v.add(state::binary(op, k, r))),
                },
            });
        }
        result
    }
}

use super::{Evaluation, Frame, Term};

impl Evaluation<'_> {
    pub(super) fn values(
        &mut self,
        path: &str,
        term: &Term,
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Values, String> {
        if depth >= 24 || self.remaining == 0 {
            return Ok(Values::Top);
        }
        self.remaining -= 1;
        *self.budget = self
            .budget
            .checked_sub(1)
            .ok_or("state union budget exceeded")?;
        let module = &self.sites.modules[path];
        let next = depth + 1;
        if let Some(v) = self.read_store(path, term, depth)? {
            return Ok(v);
        }
        match term {
            Term::Method(m) if matches!(m.name.as_str(), "reduce" | "reduceRight") => {
                self.fold_values(path, m, frame, depth)
            }
            Term::Optional(span, receiver, key) => {
                self.optional_field(path, *span, receiver, key, frame, depth)
            }
            Term::Operator(op, pair) => {
                let left = self.values(path, &pair.0, frame, next)?;
                if left == Values::Top {
                    return Ok(Values::Top);
                }
                let right = self.values(path, &pair.1, frame, next)?;
                Ok(left.apply(op, right))
            }
            Term::Exits(span, exits) if self.record(path, *span, "return")? => {
                self.exit_values(path, exits, frame, next)
            }
            Term::Call(slot, _) | Term::Action(slot) | Term::Initializer(slot)
                if let Some((owner, id)) = self.called(path, *slot, frame, depth)?
                    && let Some(summary) = self.sites.modules[owner].defs.functions.get(&id)
                    && !summary.asynchronous
                    && self.record(
                        owner,
                        self.sites.modules[owner].functions[&id].0,
                        "return",
                    )? =>
            {
                let child = Self::call_frame(path, summary, term, frame);
                self.exit_values(owner, &summary.exits, &child, next)
            }
            Term::Action(slot) | Term::Initializer(slot)
                if module.defs.flow.formals.contains_key(slot)
                    && self.called(path, *slot, frame, depth)?.is_none() =>
            {
                self.values(path, &Term::Reference(*slot), frame, next)
            }
            Term::Reference(slot) if frame.previous.is_none_or(|(id, _)| id != *slot) => {
                if let Some(i) = frame.params.iter().position(|s| *s == Some(*slot)) {
                    if let Some(c) = &frame.caller
                        && let Some(arg) = c.args.get(i)
                    {
                        let v = self.values(c.path, arg, c.parent, next)?;
                        return self.default_values(path, *slot, v, frame, next);
                    }
                } else if let Some((span, src)) = module.defs.constants.get(slot)
                    && self.record(path, *span, "binding")?
                {
                    return self.values(path, src, frame, next);
                } else if let Some(v) = self.parameter_values(path, *slot, next)? {
                    return self.default_values(path, *slot, v, &Frame::default(), next);
                }
                Ok(Values::from_domain(self.results(path, term, frame, next)?))
            }
            Term::Restricted(span, id, which) if self.record(path, *span, "guard")? => Ok(self
                .values(path, &Term::Reference(*id), frame, next)?
                .without(which)),
            _ => Ok(Values::from_domain(self.results(path, term, frame, next)?)),
        }
    }

    fn default_values(
        &mut self,
        path: &str,
        slot: u32,
        v: Values,
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Values, String> {
        let rest = v.without("undefined");
        if rest != v
            && let Some((span, t)) = self.sites.modules[path].defs.defaults.get(&slot)
        {
            if !self.record(path, *span, "binding")? {
                return Ok(Values::Top);
            }
            return Ok(rest.join(self.values(path, t, frame, depth)?));
        }
        Ok(v)
    }

    fn exit_values(
        &mut self,
        path: &str,
        exits: &[Term],
        frame: &Frame<'_>,
        depth: u8,
    ) -> Result<Values, String> {
        let mut v = Values::BOTTOM;
        for e in exits {
            v = v.join(self.values(path, e, frame, depth)?);
            if v == Values::Top {
                break;
            }
        }
        Ok(v)
    }

    fn parameter_values(
        &mut self,
        path: &str,
        slot: u32,
        depth: u8,
    ) -> Result<Option<Values>, String> {
        let module = &self.sites.modules[path];
        let defs = &module.defs;
        let mut v = Values::BOTTOM;
        if let Some(inputs) = defs.inputs.get(&slot) {
            for (span, t) in inputs {
                if !self.record(path, *span, "argument")? {
                    return Ok(Some(Values::Top));
                }
                v = v.join(self.values(path, t, &Frame::default(), depth)?);
                if v == Values::Top {
                    break;
                }
            }
        } else {
            let formal = defs
                .flow
                .formals
                .get(&slot)
                .filter(|(_, _, p)| p.is_empty())
                .map(|(owner, i, _)| (*owner, *i))
                .or_else(|| defs.application.defaults.get(&slot).copied());
            let Some((owner, i)) = formal else {
                return Ok(None);
            };
            let Some(sources) = defs.application.incoming.get(&owner) else {
                return Ok(None);
            };
            if !self.record(path, module.functions[&owner].0, "application_argument")? {
                return Ok(Some(Values::Top));
            }
            for (caller, key) in sources {
                for (span, args) in &self.sites.modules[caller].defs.application.uses[key] {
                    if !self.record(caller, *span, "application_argument")? {
                        return Ok(Some(Values::Top));
                    }
                    let t = args.get(i).unwrap_or(&Term::Value("undefined"));
                    v = v.join(self.values(caller, t, &Frame::default(), depth)?);
                    if v == Values::Top {
                        return Ok(Some(v));
                    }
                }
            }
        }
        Ok(Some(v))
    }
}
