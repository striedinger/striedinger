use super::{Instant, Json, Snapshot, json};
use parity_core::{script_pair, stderr_pair};

pub(super) fn scan(outputs: &[Snapshot; 2], report: &mut Json) {
    scan_pairs(
        outputs,
        report,
        "script_checks",
        crate::proof::scripts::analysis,
        |pair| {
            pair.iter().any(|s| s.contains("dangerouslySetInnerHTML"))
                && pair.iter().all(|s| s.contains("replaceAll"))
        },
        |pair| script_pair(pair).map(|result| result.map(|sites| json!(sites))),
    );
    scan_pairs(
        outputs,
        report,
        "stderr_checks",
        crate::proof::stderr::analysis,
        |pair| {
            pair.iter().any(|s| s.contains("console.warn("))
                && pair.iter().any(|s| s.contains("process.stderr.write("))
        },
        |pair| stderr_pair(pair).map(|result| result.map(|sites| json!(sites))),
    );
}

fn scan_pairs(
    outputs: &[Snapshot; 2],
    report: &mut Json,
    section: &str,
    analysis: fn(&[Json], usize, bool, f64) -> Json,
    candidate: fn([&str; 2]) -> bool,
    extract: fn([&str; 2]) -> Result<Option<Json>, String>,
) {
    let start = Instant::now();
    let mut scanned = 0;
    let mut matches = Vec::new();
    let mut truncated = false;
    for (path, a) in &outputs[0].files {
        let Some(b) = outputs[1].files.get(path) else {
            continue;
        };
        let (Ok(left), Ok(right)) = (a.source(), b.source()) else {
            continue;
        };
        let pair = [left.text, right.text];
        if pair[0] == pair[1] || !candidate(pair) {
            continue;
        }
        if scanned == 64 {
            truncated = true;
            break;
        }
        scanned += 1;
        match extract(pair) {
            Ok(Some(sites)) if matches.len() < 8 => {
                matches
                    .push(json!({"path":path,"emitted_sha256":[a.digest,b.digest],"sites":sites}));
            }
            Ok(None) => (),
            _ => {
                truncated = true;
                break;
            }
        }
    }
    if truncated || !matches.is_empty() {
        report[section] = analysis(
            &matches,
            scanned,
            truncated,
            start.elapsed().as_secs_f64() * 1000.0,
        );
    }
}
