mod lower;

use super::super::links;
use super::{BTreeMap, Evaluation, Range, Term};
use std::collections::BTreeSet;

#[derive(Default)]
pub(super) struct Plans {
    rules: BTreeMap<u32, (Range, Rule)>,
    exposed: BTreeSet<u32>,
    deliveries: BTreeSet<Range>,
    records: BTreeSet<u32>,
    props: BTreeMap<Range, Projection>,
}

struct Projection {
    function: u32,
    arguments: [u32; 2],
}

enum Rule {
    Identity,
    Lookup,
    Merge,
    Project,
    Apply(Projection),
    Forward(u32, Vec<usize>),
    Cache(u32),
    Await(u32),
    Compose {
        lookup: u32,
        merge: u32,
        loaders: Vec<u32>,
    },
    Alternatives(Vec<(String, String)>),
    Record(BTreeSet<String>, Option<u32>, Vec<u32>),
    Keys(BTreeSet<String>, Vec<u32>),
}

#[derive(PartialEq, Eq)]
enum Fact {
    Identity,
    Lookup,
    Merge,
    Project(usize, usize),
    AsyncLookup,
    Translator,
    Projected,
    Loader(bool),
    Record(bool),
    Keys(bool),
    Unknown,
}

impl Evaluation<'_> {
    fn alternatives(
        &mut self,
        path: &str,
        targets: &[(String, String)],
        key: &str,
        depth: u8,
    ) -> Result<Fact, String> {
        let mut required = true;
        for (from, name) in targets {
            let Some(target) = self.index[path]
                .requests
                .iter()
                .find(|r| r.kind == "dynamic" && r.specifier == *from)
                .and_then(|r| r.target.as_deref())
            else {
                return Ok(Fact::Unknown);
            };
            if !self.index[target].exports.excludes_then() {
                return Ok(Fact::Unknown);
            }
            let Some((provider, export)) = links::provider(self.index, target, name, self.budget)?
            else {
                return Ok(Fact::Unknown);
            };
            let Some(&slot) = self.sites.modules[provider].exports.get(export) else {
                return Ok(Fact::Unknown);
            };
            let Fact::Record(has) = self.fact(provider, slot, key, depth)? else {
                return Ok(Fact::Unknown);
            };
            required &= has;
        }
        Ok(Fact::Loader(required))
    }

    fn fact(&mut self, path: &str, id: u32, key: &str, depth: u8) -> Result<Fact, String> {
        if depth >= 24 || self.remaining == 0 {
            return Ok(Fact::Unknown);
        }
        self.remaining -= 1;
        *self.budget = self
            .budget
            .checked_sub(1)
            .ok_or("dictionary resolution budget exceeded")?;
        if self.sites.modules[path]
            .defs
            .dictionaries
            .exposed
            .contains(&id)
        {
            return Ok(Fact::Unknown);
        }
        let (path, id) = self
            .sites
            .locate(path, id, self.index, self.budget)?
            .unwrap_or((path, id));
        let plans = &self.sites.modules[path].defs.dictionaries;
        if plans.exposed.contains(&id) {
            return Ok(Fact::Unknown);
        }
        let Some((span, rule)) = plans.rules.get(&id) else {
            return Ok(Fact::Unknown);
        };
        if !matches!(rule,Rule::Record(keys,_,_) if !keys.contains(key))
            && !self.record(path, *span, "immutable_data")?
        {
            return Ok(Fact::Unknown);
        }
        self.follow(path, rule, key, depth + 1)
    }

    fn follow(&mut self, path: &str, rule: &Rule, key: &str, next: u8) -> Result<Fact, String> {
        Ok(match rule {
            Rule::Identity => Fact::Identity,
            Rule::Merge => Fact::Merge,
            Rule::Project => Fact::Project(0, 1),
            Rule::Apply(p) if self.projected(path, p, key, next)? => Fact::Projected,
            Rule::Lookup => Fact::Lookup,
            Rule::Record(keys, identity, spreads) => {
                if let Some(f) = identity
                    && self.fact(path, *f, key, next)? != Fact::Identity
                {
                    return Ok(Fact::Unknown);
                }
                let mut found = keys.contains(key);
                for &slot in spreads {
                    let Fact::Record(has) = self.fact(path, slot, key, next)? else {
                        return Ok(Fact::Unknown);
                    };
                    found |= has;
                }
                Fact::Record(found)
            }
            Rule::Keys(keys, spreads) => {
                let mut found = keys.contains(key);
                for &s in spreads {
                    let Fact::Keys(has) = self.fact(path, s, key, next)? else {
                        return Ok(Fact::Unknown);
                    };
                    found |= has;
                }
                Fact::Keys(found)
            }
            Rule::Forward(target, args) => match self.fact(path, *target, key, next)? {
                Fact::Project(i, j) if args.len() == 2 => Fact::Project(args[i], args[j]),
                Fact::AsyncLookup => Fact::AsyncLookup,
                _ => Fact::Unknown,
            },
            Rule::Cache(target)
                if !self.index[path]
                    .requests
                    .iter()
                    .any(|r| r.specifier == "react" && r.target.is_some())
                    && self.fact(path, *target, key, next)? == Fact::AsyncLookup =>
            {
                Fact::AsyncLookup
            }
            Rule::Await(target) if self.fact(path, *target, key, next)? == Fact::AsyncLookup => {
                Fact::Translator
            }
            Rule::Alternatives(targets) => self.alternatives(path, targets, key, next)?,
            Rule::Compose {
                lookup,
                merge,
                loaders,
            } if self.fact(path, *lookup, key, next)? == Fact::Lookup
                && self.fact(path, *merge, key, next)? == Fact::Merge =>
            {
                let mut guaranteed = false;
                for &s in loaders {
                    let Fact::Loader(has) = self.fact(path, s, key, next)? else {
                        return Ok(Fact::Unknown);
                    };
                    guaranteed |= has;
                }
                if guaranteed {
                    Fact::AsyncLookup
                } else {
                    Fact::Unknown
                }
            }
            _ => Fact::Unknown,
        })
    }

    fn projected(
        &mut self,
        path: &str,
        call: &Projection,
        key: &str,
        depth: u8,
    ) -> Result<bool, String> {
        let Fact::Project(keys, lookup) = self.fact(path, call.function, key, depth)? else {
            return Ok(false);
        };
        Ok(
            self.fact(path, call.arguments[keys], key, depth)? == Fact::Keys(true)
                && self.fact(path, call.arguments[lookup], key, depth)? == Fact::Translator,
        )
    }

    fn delivered_field(
        &mut self,
        path: &str,
        slot: u32,
        key: &str,
        depth: u8,
    ) -> Result<bool, String> {
        let m = &self.sites.modules[path];
        let d = &m.defs;
        if !d.dictionaries.records.contains(&slot)
            || d.rows.written.contains(&slot)
            || d.dictionaries.exposed.contains(&slot)
            || !super::props::ordinary(key)
        {
            return Ok(false);
        }
        let Some((at, Term::FreshRecord(alloc, fields))) = d.constants.get(&slot) else {
            return Ok(false);
        };
        let Some((span, value)) = fields.get(key) else {
            return Ok(false);
        };
        if !self.record(path, *at, "immutable_data")?
            || !self.record(path, *alloc, "allocation")?
            || !self.record(path, *span, "field")?
        {
            return Ok(false);
        }
        match value {
            Term::Text(_) | Term::Value("string") => Ok(true),
            Term::Call(target, args)
                if let [Term::Text(input)] = args.as_slice()
                    && matches!(d.dictionaries.rules.get(target), Some((_, Rule::Await(_)))) =>
            {
                Ok(self.fact(path, *target, input, depth)? == Fact::Translator)
            }
            _ => Ok(false),
        }
    }

    pub(super) fn dictionary(
        &mut self,
        path: &str,
        id: u32,
        key: &str,
        depth: u8,
    ) -> Result<bool, String> {
        if depth >= 24 || self.remaining == 0 {
            return Ok(false);
        }
        let m = &self.sites.modules[path];
        if m.defs.dictionaries.exposed.contains(&id) {
            return Ok(false);
        }
        let Some((component, prop)) = m.defs.props.get(&id) else {
            return Ok(matches!(
                m.defs.dictionaries.rules.get(&id),
                Some((_, Rule::Apply(_)))
            ) && self.fact(path, id, key, depth)? == Fact::Projected);
        };
        let Some(callers) = m.forwarded.immutable_callers(*component) else {
            return Ok(false);
        };
        self.remaining -= 1;
        for (caller, site) in callers {
            let Some((span, term)) = self.sites.modules[caller]
                .defs
                .configs
                .get(site)
                .and_then(|p| p.get(prop))
            else {
                return Ok(false);
            };
            if self.index[caller]
                .barriers
                .contains("noncanonical_jsx_runtime")
                || !self.record(caller, *span, "immutable_data")?
            {
                return Ok(false);
            }
            let plans = &self.sites.modules[caller].defs.dictionaries;
            let proven = if let Some(projection) = plans.props.get(span) {
                self.projected(caller, projection, key, depth + 1)?
            } else if let Term::Reference(s) | Term::Local(s, "record") = term {
                self.delivered_field(caller, *s, key, depth + 1)?
                    || self.dictionary(caller, *s, key, depth + 1)?
            } else {
                false
            };
            if !proven {
                return Ok(false);
            }
        }
        Ok(true)
    }
}
