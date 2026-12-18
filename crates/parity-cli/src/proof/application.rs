use super::{
    CALLBACK, CALLBACK_AUDIT, DISCARD, DISCARD_AUDIT, Json, audit, json, pinned_lean, run_lean,
    sha256,
};
use std::time::Instant;

const RULE: &str = include_str!("../../../parity-core/proofs/Application.lean");
const THEOREMS: [&str; 16] = [
    "relocate",
    "eliminate",
    "awaitMethod",
    "select",
    "insertInert",
    "inlineReceiver",
    "guardResult",
    "skipEffect",
    "consumerSchedule",
    "share",
    "sameLifecycle",
    "discardReactions",
    "cancelBeforeCatch",
    "fifoReactions",
    "tryResult",
    "catchResult",
];

pub(crate) fn check(report: &mut Json) -> Result<(), String> {
    let version = pinned_lean()?;
    let start = Instant::now();
    let rules = format!("{RULE}\n{CALLBACK}\n{DISCARD}");
    let output = run_lean(&rules)?;
    let ms = start.elapsed().as_secs_f64() * 1000.;
    if output.status.code() == Some(124) {
        report["status"] = json!("TIMEOUT");
        return Err("application rules exceeded the 20-second Lean deadline".into());
    }
    let expected = THEOREMS
        .map(|name| format!("'Parity.Application.{name}' does not depend on any axioms"))
        .join("\n");
    audit(
        &output,
        &format!("{expected}\n{CALLBACK_AUDIT}\n{DISCARD_AUDIT}"),
    )?;
    let names: Vec<_> = THEOREMS
        .into_iter()
        .chain(["Parity.Callback.sameHistory", "Parity.Discard.sameCalls"])
        .collect();
    report["rules"] = json!({"sha256":sha256(rules.as_bytes()),"lean":version,"theorems":names,"axioms":[],"duration_ms":ms,
        "scope":"Generic ordered projection, return, method/await, branch, callback history, inert initialization, receiver, scheduler, sharing, lifecycle, discarded reactions, cancellation, FIFO scheduling, try/catch completion and discarded private result laws. Rust checks applicability and composes emitted modules."});
    Ok(())
}
