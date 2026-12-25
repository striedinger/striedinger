use super::{
    AstKind, BTreeMap, BindingPattern, Definitions, Evaluation, Kind, Range, Semantic, Source,
    UNKNOWN, bytes, stable,
};
use oxc_ast::ast::BindingIdentifier;

pub(super) struct Parameter {
    name: String,
    span: Range,
    facts: BTreeMap<String, Kind>,
}

fn kind(name: &str) -> Option<Kind> {
    [
        "string",
        "number",
        "boolean",
        "bigint",
        "array",
        "record",
        "map",
        "set",
        "promise",
        "blob",
        "typed_array",
    ]
    .into_iter()
    .find(|k| *k == name)
}

impl Definitions {
    pub(in super::super) fn parameters(
        &mut self,
        sem: &Semantic<'_>,
        domains: &BTreeMap<String, String>,
    ) {
        for node in sem.nodes().iter() {
            if let AstKind::FormalParameterRest(p) = node.kind()
                && let BindingPattern::BindingIdentifier(id) = &p.rest.argument
            {
                self.parameter(sem, id, domains);
            }
            let AstKind::FormalParameter(p) = node.kind() else {
                continue;
            };
            let mut bind = |pat: &BindingPattern<'_>| {
                let inner = match pat {
                    BindingPattern::AssignmentPattern(a) => &a.left,
                    other => other,
                };
                if let BindingPattern::BindingIdentifier(id) = inner {
                    self.parameter(sem, id, domains);
                }
            };
            match &p.pattern {
                BindingPattern::ObjectPattern(o) => {
                    for prop in &o.properties {
                        bind(&prop.value);
                    }
                }
                BindingPattern::ArrayPattern(a) => {
                    for pat in a.elements.iter().flatten() {
                        bind(pat);
                    }
                }
                other => bind(other),
            }
        }
    }

    fn parameter(
        &mut self,
        sem: &Semantic<'_>,
        id: &BindingIdentifier<'_>,
        domains: &BTreeMap<String, String>,
    ) {
        let Some(slot) = stable(sem.scoping(), id) else {
            return;
        };
        let name = id.name.as_str();
        let Some(root) = domains.get(name).and_then(|k| kind(k)) else {
            return;
        };
        let mut facts = BTreeMap::from([(String::new(), root)]);
        if root == "array"
            && let Some(element) = domains.get(&format!("{name}[]")).and_then(|k| kind(k))
        {
            facts.insert("[]".to_owned(), element);
        }
        if root == "record" {
            let prefix = format!("{name}.");
            for (path, ty) in domains.range(prefix.clone()..).take(64) {
                let Some(field) = path.strip_prefix(&prefix) else {
                    break;
                };
                if !field.is_empty()
                    && let Some(ty) = kind(ty)
                {
                    facts.insert(field.to_owned(), ty);
                }
            }
        }
        self.parameters.insert(
            slot,
            Parameter {
                name: name.to_owned(),
                span: bytes(id.span),
                facts,
            },
        );
    }
}

impl Evaluation<'_> {
    pub(super) fn parameter(&mut self, path: &str, slot: u32, field: &str) -> Result<Kind, String> {
        let Some(param) = self.sites.modules[path].defs.parameters.get(&slot) else {
            return Ok(UNKNOWN);
        };
        let Some(&kind) = param.facts.get(field) else {
            return Ok(UNKNOWN);
        };
        if self.trace.len() >= 64 {
            return Ok(UNKNOWN);
        }
        *self.budget = self
            .budget
            .checked_sub(1 + path.len() / 32)
            .ok_or("parameter evidence budget exceeded")?;
        let name = match field {
            "" => param.name.clone(),
            "[]" => format!("{}[]", param.name),
            _ => format!("{}.{field}", param.name),
        };
        let source = Source {
            module: path.to_owned(),
            span: param.span,
            rule: "parameter_domain",
            domain: Some((name, kind)),
        };
        if !self.trace.contains(&source) {
            self.trace.push(source);
        }
        Ok(kind)
    }
}
