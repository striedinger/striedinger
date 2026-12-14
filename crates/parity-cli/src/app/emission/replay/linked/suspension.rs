use super::{BTreeMap, Json, json, sha256};
use parity_core::{ENTRY_GUARD, GuardedBody};
use std::fmt::Write;

fn instrument(source: &str, entries: &[GuardedBody]) -> Option<String> {
    let mut insertions = BTreeMap::<usize, String>::new();
    for entry in entries {
        let [start, end] = entry.body.map(|i| i as usize);
        let body = source.get(start..end)?;
        if entry.expression {
            write!(insertions.entry(start).or_default(), "({ENTRY_GUARD}(),").ok()?;
            insertions.entry(end).or_default().push(')');
        } else {
            if !body.starts_with('{') || !body.ends_with('}') {
                return None;
            }
            write!(insertions.entry(start + 1).or_default(), "{ENTRY_GUARD}();").ok()?;
        }
    }
    let mut text = String::with_capacity(source.len() + 128);
    let mut cursor = 0;
    for (pos, addition) in insertions {
        text.push_str(source.get(cursor..pos)?);
        text.push_str(&addition);
        cursor = pos;
    }
    text.push_str(source.get(cursor..)?);
    write!(
        text,
        "\n;import {{deny as {ENTRY_GUARD}}} from 'parity:renderer';"
    )
    .ok()?;
    Some(text)
}

#[derive(Default)]
pub(super) struct Guards {
    sources: BTreeMap<String, String>,
    evidence: BTreeMap<String, Json>,
}

impl Guards {
    pub(super) fn add(&mut self, path: &str, source: &str, entries: &[GuardedBody]) -> Option<()> {
        let text = instrument(source, entries)?;
        self.evidence.insert(
            path.to_owned(),
            json!({
                "bytes":source.len(),"entries":entries,
                "sha256":sha256(source.as_bytes()),"audited_sha256":sha256(text.as_bytes())
            }),
        );
        self.sources.insert(format!("web:{path}"), text);
        Some(())
    }

    pub(super) fn attach(self, input: &mut Json, evidence: &mut Json) {
        if !self.sources.is_empty() {
            input["audited"] = json!(self.sources);
            evidence["entry_guards"] = json!(self.evidence);
        }
    }
}
