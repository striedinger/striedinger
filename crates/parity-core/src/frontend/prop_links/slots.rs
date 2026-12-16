use super::{Bytes, Site, range};
use crate::frontend::evaluation::Kind;
use serde::Serialize;

#[derive(Serialize)]
struct Pair {
    kind: Kind,
    slots: [Bytes; 2],
    declarations: [Bytes; 2],
}

#[derive(Serialize)]
pub(super) struct Mapping {
    functions: [Bytes; 2],
    pairs: Vec<Pair>,
}

impl Mapping {
    pub(super) fn between(sources: [&str; 2], a: &Site, b: &Site) -> Option<Self> {
        let (x, y) = (a.frame.as_ref()?, b.frame.as_ref()?);
        if x.function.source_text(sources[0]) != y.function.source_text(sources[1])
            || a.call[0] - x.function.start != b.call[0] - y.function.start
            || x.reads.len() != y.reads.len()
            || x.reads.is_empty()
        {
            return None;
        }
        let mut pairs: Vec<Pair> = Vec::new();
        for (l, r) in x.reads.iter().zip(&y.reads) {
            if l.kind != r.kind
                || l.declaration.source_text(sources[0]) != r.declaration.source_text(sources[1])
                || l.slot[0] - l.declaration.start != r.slot[0] - r.declaration.start
                || l.slot[1] - l.declaration.start != r.slot[1] - r.declaration.start
                || (l.kind == Kind::Local
                    && l.slot[0] - x.function.start != r.slot[0] - y.function.start)
            {
                return None;
            }
            if let Some(prev) = pairs
                .iter()
                .find(|p| p.slots[0] == l.slot || p.slots[1] == r.slot)
            {
                if prev.slots != [l.slot, r.slot] {
                    return None;
                }
                continue;
            }
            pairs.push(Pair {
                kind: l.kind,
                slots: [l.slot, r.slot],
                declarations: [range(l.declaration), range(r.declaration)],
            });
        }
        Some(Self {
            functions: [range(x.function), range(y.function)],
            pairs,
        })
    }
}
