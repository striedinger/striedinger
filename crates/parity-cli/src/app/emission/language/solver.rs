use super::{Json, json, sha256};
use parity_core::PathQuery;
use std::process::{Command, Stdio};

#[derive(Default)]
pub(super) struct Stats {
    pub queries: usize,
    pub unsat: usize,
    pub failed: usize,
    pub vectors: usize,
    pub pairs: usize,
    pub failed_replays: usize,
}

impl Stats {
    pub fn merge(&mut self, other: &Self) {
        self.queries += other.queries;
        self.unsat += other.unsat;
        self.failed += other.failed;
        self.vectors += other.vectors;
        self.pairs += other.pairs;
        self.failed_replays += other.failed_replays;
    }
}

fn run(queries: &[(usize, &PathQuery)]) -> Option<String> {
    let mut script = String::from(
        "(set-option :timeout 100)\n(set-option :rlimit 250000)\n(set-logic QF_LIA)\n",
    );
    for (_, query) in queries {
        script.push_str("(push)\n");
        script.push_str(query.smt());
        script.push_str("(pop)\n(echo \"end\")\n");
    }
    let child = Command::new("/usr/bin/timeout")
        .args(["-k", "1", "2", "z3", "-memory:128", "-in", "-smt2"])
        .env_clear()
        .env("PATH", std::env::var_os("PATH")?)
        .current_dir("/")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .ok()?;
    let result = crate::feed(child, &script).ok()?;
    if !matches!(result.status.code(), Some(0 | 1)) || !result.stderr.is_empty() {
        return None;
    }
    String::from_utf8(result.stdout).ok()
}

fn decode(row: &str, width: usize) -> Option<Vec<usize>> {
    let mut pairs = row.strip_prefix("sat\n(")?.strip_suffix(')')?.trim();
    let mut numbers = Vec::new();
    for i in 0..width {
        let (value, rest) = pairs.strip_prefix(&format!("(p{i} "))?.split_once(')')?;
        numbers.push(value.parse().ok()?);
        pairs = rest.trim_start();
    }
    pairs.is_empty().then_some(numbers)
}

pub(super) fn propose(
    items: &mut [Json],
    queries: &[Vec<PathQuery>],
    rows: &[Json],
    stats: &mut Stats,
) -> Vec<usize> {
    let pending = queries
        .iter()
        .enumerate()
        .filter(|(i, _)| rows[*i].is_null())
        .flat_map(|(i, group)| group.iter().map(move |q| (i, q)))
        .collect::<Vec<_>>();
    let mut suggestions = vec![Vec::<Json>::new(); items.len()];
    stats.queries = pending.len();
    for chunk in pending.chunks(12) {
        let Some(output) = run(chunk) else {
            stats.failed += chunk.len();
            continue;
        };
        let blocks = output.split_terminator("end\n").collect::<Vec<_>>();
        if blocks.len() != chunk.len() || !output.ends_with("end\n") {
            stats.failed += chunk.len();
            continue;
        }
        for (&(i, query), answer) in chunk.iter().zip(blocks) {
            if answer.starts_with("unsat\n") {
                stats.unsat += 1;
                continue;
            }
            let Some(input) =
                decode(answer.trim(), query.width()).and_then(|v| query.materialize(&v))
            else {
                stats.failed += 1;
                continue;
            };
            let mut vector = json!(input);
            if items[i]["inputs"]
                .as_array()
                .is_some_and(|xs| xs.contains(&vector))
                || items[i]["calls"].as_array().is_some_and(|xs| {
                    xs.iter().any(|x| {
                        x["name"] == vector["name"] && x["arguments"] == vector["arguments"]
                    })
                })
                || suggestions[i]
                    .iter()
                    .any(|x| x["name"] == vector["name"] && x["arguments"] == vector["arguments"])
            {
                continue;
            }
            vector["query"] = json!(sha256(query.smt().as_bytes()));
            suggestions[i].push(vector);
        }
    }
    let mut selected = Vec::new();
    for (i, vectors) in suggestions.into_iter().enumerate() {
        if vectors.is_empty() {
            continue;
        }
        stats.vectors += vectors.len();
        items[i]["inputs"] = Json::Array(vectors);
        items[i]["symbolic"] = json!(true);
        selected.push(i);
    }
    stats.pairs = selected.len();
    selected
}

#[cfg(test)]
mod tests {
    use super::decode;
    #[test]
    fn require_exact_numeric_model() {
        assert_eq!(decode("sat\n((p0 24)\n (p1 0))", 2), Some(vec![24, 0]));
        for input in [
            "unknown",
            "unsat",
            "sat\n((p0 1))",
            "sat\n((p1 0)(p0 1))",
            "sat\n((p0 1)(p0 0))",
            "sat\n((p0 1)(p1 0))x",
            "sat\n((p0 -1)(p1 0))",
        ] {
            assert!(decode(input, 2).is_none());
        }
    }
}
