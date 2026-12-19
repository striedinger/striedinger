pub(crate) mod application;
mod batch;
pub(crate) mod choice;
pub(crate) mod controls;
pub(crate) mod hosts;
pub(crate) mod interactions;
mod links;
pub(crate) mod loaders;
pub(crate) mod pages;
pub(crate) mod prop_links;
pub(crate) mod registrations;
pub(crate) mod scripts;
pub(crate) mod stderr;
pub(crate) use batch::verify as verify_batch;

use crate::{feed, language, version, write_new};
use parity_core::{
    Certificate, Domain, Language, PROOF_SOURCE_BYTES, SourceBinding, output_model, sha256,
};
use serde_json::{Value as Json, json};
use std::{
    fs,
    io::Read,
    process::{Command, Stdio},
    time::Instant,
};

pub(crate) const SEARCH_PARAM: &str = include_str!("../../parity-core/proofs/SearchParam.lean");
pub(crate) const QUERY_LOADER: &str = include_str!("../../parity-core/proofs/QueryLoader.lean");
const SEARCH_PARAM_AUDIT: &str = "'Parity.SearchParam.query' does not depend on any axioms";
const QUERY_LOADER_AUDIT: &str = "'Parity.QueryLoader.sameTrace' does not depend on any axioms";
pub(crate) const PACKAGE_RESOLUTION: &str =
    include_str!("../../parity-core/proofs/PackageResolution.lean");
const PACKAGE_RESOLUTION_AUDIT: &str = "
'Parity.PackageResolution.covered' does not depend on any axioms
'Parity.PackageResolution.sameEntry' does not depend on any axioms
'Parity.PackageResolution.enumerated' does not depend on any axioms";
pub(crate) const PACKAGE: &str = include_str!("../../parity-core/proofs/Package.lean");
const PACKAGE_AUDIT: &str = "
'Parity.Package.transfer' does not depend on any axioms
'Parity.Package.entries' does not depend on any axioms";
pub(crate) const INITIALIZATION: &str =
    include_str!("../../parity-core/proofs/Initialization.lean");
const INITIALIZATION_AUDIT: &str = "
'Parity.Initialization.compile' does not depend on any axioms
'Parity.Initialization.equivalent' does not depend on any axioms";
pub(crate) const CLOSED_BINDING: &str = include_str!("../../parity-core/proofs/ClosedBinding.lean");
const CLOSED_BINDING_AUDIT: &str = "
'Parity.ClosedBinding.present' does not depend on any axioms
'Parity.ClosedBinding.project' does not depend on any axioms
'Parity.ClosedBinding.relocation' does not depend on any axioms
'Parity.ClosedBinding.compose' does not depend on any axioms";
pub(crate) const GUARDED_CALLS: &str = include_str!("../../parity-core/proofs/GuardedCalls.lean");
const GUARDED_CALLS_AUDIT: &str = "
'Parity.GuardedCalls.restrict' does not depend on any axioms
'Parity.GuardedCalls.sameBranch' does not depend on any axioms";
pub(crate) const ESM_LINKS: &str = include_str!("../../parity-core/proofs/EsmLinks.lean");
const ESM_LINKS_AUDIT: &str = "
'Parity.EsmLinks.split' does not depend on any axioms
'Parity.EsmLinks.reexport' does not depend on any axioms
'Parity.EsmLinks.sameLink' does not depend on any axioms";
pub(crate) const DISCARD: &str = include_str!("../../parity-core/proofs/Discard.lean");
const DISCARD_AUDIT: &str = "'Parity.Discard.sameCalls' does not depend on any axioms";
pub(crate) const CALLBACK: &str = include_str!("../../parity-core/proofs/Callback.lean");
const CALLBACK_AUDIT: &str = "'Parity.Callback.sameHistory' does not depend on any axioms";
pub(crate) const RANGE_WRITE: &str = include_str!("../../parity-core/proofs/RangeWrite.lean");
const RANGE_WRITE_AUDIT: &str = "
'Parity.RangeWrite.traceCorrect' does not depend on any axioms
'Parity.RangeWrite.agreement' does not depend on any axioms";
pub(crate) const REACTION: &str = include_str!("../../parity-core/proofs/Reaction.lean");
const REACTION_AUDIT: &str = "
'Parity.Reaction.sound' does not depend on any axioms
'Parity.Reaction.schedule' does not depend on any axioms";
pub(crate) const ASYNC_EXIT: &str = include_str!("../../parity-core/proofs/AsyncExit.lean");
const ASYNC_EXIT_AUDIT: &str = "
'Parity.AsyncExit.sound' does not depend on any axioms
'Parity.AsyncExit.primitive' does not depend on any axioms";
pub(crate) const JOIN: &str = include_str!("../../parity-core/proofs/Join.lean");
const JOIN_AUDIT: &str = "'Parity.Join.sameForecast' depends on axioms: [propext]";
pub(crate) const ROLE_QUERIES: &str = include_str!("../../parity-core/proofs/RoleQueries.lean");
pub(crate) const SUBTREE_QUERIES: &str =
    include_str!("../../parity-core/proofs/SubtreeQueries.lean");
pub(crate) const LIST_QUERIES: &str = include_str!("../../parity-core/proofs/ListQueries.lean");
pub(crate) const LIST_VISITS: &str = include_str!("../../parity-core/proofs/ListVisits.lean");
const ROLE_QUERIES_AUDIT: &str = "'Parity.RoleQueries.sound' does not depend on any axioms";
const SUBTREE_QUERIES_AUDIT: &str = "'Parity.SubtreeQueries.sound' does not depend on any axioms";
const LIST_QUERIES_AUDIT: &str = "'Parity.ListQueries.sound' does not depend on any axioms";
const LIST_VISITS_AUDIT: &str = "'Parity.ListVisits.sound' does not depend on any axioms";
const ASCII_LETTERS: &str = include_str!("../../parity-core/proofs/AsciiLetters.lean");
const ASCII_LETTERS_AUDIT: &str =
    "'Parity.AsciiLetters.sameTrace' depends on axioms: [propext, Classical.choice, Quot.sound]";
pub(crate) const UNICODE_RUNS: &str = include_str!("../../parity-core/proofs/UnicodeRuns.lean");
const UNICODE_RUNS_AUDIT: &str = "'Parity.UnicodeRuns.sameRuns' does not depend on any axioms";
const UNICODE_MATCHES: &str = include_str!("../../parity-core/proofs/UnicodeMatches.lean");
const UNICODE_MATCHES_AUDIT: &str =
    "'Parity.UnicodeMatches.sameMatches' does not depend on any axioms";
const UNICODE_SCAN: &str = include_str!("../../parity-core/proofs/UnicodeScan.lean");
const UNICODE_SCAN_AUDIT: &str =
    "'Parity.UnicodeScan.sameFirstMatch' does not depend on any axioms";
const JSX_PATHS: &str = include_str!("../../parity-core/proofs/JsxPaths.lean");
const JSX_PATHS_AUDIT: &str = "'Parity.Paths.preserve' does not depend on any axioms";
const JSX_ORDER: &str = include_str!("../../parity-core/proofs/JsxOrder.lean");
const JSX_ORDER_AUDIT: &str =
    "'Parity.NumericOrder.partitionCorrect' does not depend on any axioms";
const JSX_GUARD: &str = include_str!("../../parity-core/proofs/JsxGuard.lean");
const STRICT_SWAP: &str = include_str!("../../parity-core/proofs/StrictSwap.lean");
pub(crate) const BATCH_ENTRY: &str = include_str!("../../parity-core/proofs/BatchEntry.lean");
pub(crate) const BATCH_EFFECTS: &str = include_str!("../../parity-core/proofs/BatchEffects.lean");
pub(crate) const DATA_PROPS: &str = include_str!("../../parity-core/proofs/DataProps.lean");
pub(crate) const ARRAY_CALLBACKS: &str =
    include_str!("../../parity-core/proofs/ArrayCallbacks.lean");
pub(crate) const ARRAY_FORWARD: &str = include_str!("../../parity-core/proofs/ArrayForward.lean");
const JSX_GUARD_AUDIT: &str = "'Parity.Guard.doubleNegation' does not depend on any axioms";
const STRICT_SWAP_AUDIT: &str = "'Parity.StrictSwap.exchange' does not depend on any axioms";
const BATCH_ENTRY_AUDIT: &str = "'Parity.BatchEntry.traces' does not depend on any axioms";
const BATCH_EFFECTS_AUDIT: &str = "'Parity.BatchEffects.schedules' does not depend on any axioms";
const DATA_PROPS_AUDIT: &str = "'Parity.DataProps.relocation' does not depend on any axioms";
const ARRAY_CALLBACKS_AUDIT: &str =
    "'Parity.ArrayCallbacks.forwarding' does not depend on any axioms";
const ARRAY_FORWARD_AUDIT: &str = "'Parity.ArrayForward.forwarding' does not depend on any axioms";
const LEGACY: &str = include_str!("../../parity-core/proofs/Bitwise.lean");
const LEGACY_AUDIT: &str = "'Parity.bitwise_equivalence' depends on axioms: [propext, Quot.sound]";
const SOURCE_AUDIT: &str = "
'Parity.NumberModel.toInt32_ofInt32' depends on axioms: [propext, Classical.choice, Quot.sound]
'Parity.NumberModel.ofInt32_representable' depends on axioms: [propext, Classical.choice, Quot.sound]
'Parity.NumberModel.bitwise_union' depends on axioms: [propext, Classical.choice, Quot.sound]
'Parity.NumberModel.bitwise_union_binary64' depends on axioms: [propext, Classical.choice, Quot.sound]
'Parity.NumberModel.decode_representable' depends on axioms: [propext, Classical.choice, Quot.sound]
'Parity.NumberModel.toIntegerOrInfinity_nan' does not depend on any axioms
'Parity.NumberModel.toIntegerOrInfinity_infinity' does not depend on any axioms
'Parity.NumberModel.toFixedSizeInteger_infinity' depends on axioms: [propext]
'Parity.NumberModel.toIntegerOrInfinity_zero' depends on axioms: [propext]
'Parity.Source.lowering_correct' depends on axioms: [propext, Quot.sound]
'Parity.Source.translation_correct' depends on axioms: [propext, Quot.sound]
";
const OUTPUT_AUDIT: &str = "
'Parity.Output.encode_exact' depends on axioms: [propext, Classical.choice, Quot.sound]
'Parity.Output.exact_roundtrip' depends on axioms: [propext, Classical.choice, Quot.sound]
'Parity.Output.unique_bits' depends on axioms: [propext, Classical.choice, Quot.sound]
";
const NUMBER_ENTRY: &str = "
'Parity.Certificate.originalTranslation' depends on axioms: [propext]
'Parity.Certificate.candidateTranslation' depends on axioms: [propext]
'Parity.Certificate.checkedIR' depends on axioms: [propext, Classical.choice, Quot.sound]
'Parity.Certificate.checked' depends on axioms: [propext, Classical.choice, Quot.sound]
'Parity.Certificate.checkedOutput' depends on axioms: [propext, Classical.choice, Quot.sound]";

const BOOLEAN_AUDIT: &str = "
'Parity.Boolean.lowering_correct' depends on axioms: [propext, Quot.sound]
'Parity.Boolean.translation_correct' depends on axioms: [propext, Quot.sound]";
const GUARDED_AUDIT: &str = "
'Parity.Guarded.swap_correct' depends on axioms: [propext, Quot.sound]
'Parity.Guarded.translation_correct' depends on axioms: [propext, Quot.sound]";
const BOOLEAN_ENTRY: &str = "
'Parity.Certificate.originalTranslation' depends on axioms: [propext]
'Parity.Certificate.candidateTranslation' depends on axioms: [propext]
'Parity.Certificate.checkedIR' does not depend on any axioms
'Parity.Certificate.checked' depends on axioms: [propext, Quot.sound]";
const GUARDED_ENTRY: &str = "
'Parity.Certificate.originalTranslation' depends on axioms: [propext]
'Parity.Certificate.candidateTranslation' depends on axioms: [propext]
'Parity.Certificate.checkedIR' depends on axioms: [propext, Quot.sound]
'Parity.Certificate.checked' depends on axioms: [propext, Quot.sound]";
const PRIMITIVE_AUDIT: &str = "
'Parity.Primitive.lowering_correct' depends on axioms: [propext, Quot.sound]
'Parity.Primitive.translation_correct' depends on axioms: [propext, Quot.sound]
'Parity.Primitive.guarded_correct' depends on axioms: [propext, Quot.sound]
'Parity.Primitive.swap_correct' depends on axioms: [propext, Quot.sound]";
const PRIMITIVE_NUMBER_ENTRY: &str = "
'Parity.Certificate.originalTranslation' depends on axioms: [propext]
'Parity.Certificate.candidateTranslation' depends on axioms: [propext]
'Parity.Certificate.checkedIR' depends on axioms: [propext, Classical.choice, Quot.sound]
'Parity.Certificate.checkedModeled' depends on axioms: [propext, Classical.choice, Quot.sound]";
const PRIMITIVE_GUARDED_ENTRY: &str = "
'Parity.Certificate.originalTranslation' depends on axioms: [propext]
'Parity.Certificate.candidateTranslation' depends on axioms: [propext]
'Parity.Certificate.checkedIR' depends on axioms: [propext, Quot.sound]
'Parity.Certificate.checkedModeled' depends on axioms: [propext, Quot.sound]";
const CERTIFICATE_BYTES: usize = 2 * 1024 * 1024;

fn expected_audit(certificates: &[Certificate], numbered: bool) -> String {
    let mut expected = SOURCE_AUDIT.to_owned();
    if certificates.iter().any(Certificate::is_bitwise) {
        expected.push_str(OUTPUT_AUDIT);
    }
    if certificates.iter().any(Certificate::is_boolean) {
        expected.push_str(BOOLEAN_AUDIT);
    }
    let modeled = certificates.iter().any(Certificate::is_modeled);
    if modeled || certificates.iter().any(Certificate::is_guarded) {
        expected.push_str(GUARDED_AUDIT);
    }
    if modeled {
        expected.push_str(PRIMITIVE_AUDIT);
    }
    for (index, cert) in certificates.iter().enumerate() {
        let entry = if cert.is_modeled() {
            if cert.is_guarded() {
                PRIMITIVE_GUARDED_ENTRY
            } else {
                PRIMITIVE_NUMBER_ENTRY
            }
        } else if cert.is_bitwise() {
            NUMBER_ENTRY
        } else if cert.is_guarded() {
            GUARDED_ENTRY
        } else {
            BOOLEAN_ENTRY
        };
        if numbered {
            expected.push_str(&entry.replace(
                "Parity.Certificate.",
                &format!("Parity.Certificate{index}."),
            ));
        } else {
            expected.push_str(entry);
        }
    }
    expected
}

pub(crate) fn create(
    original: &str,
    candidate: &str,
    languages: [Language; 2],
    domains: &[Domain],
    path: &str,
    result: &mut Json,
) -> Result<(), String> {
    let certificate = Certificate::build(original, candidate, languages, domains)
        .inspect_err(|_| result["status"] = json!("UNSUPPORTED"))?;
    let mut evidence = result.clone();
    if let Err(error) = check(&certificate, None, &mut evidence) {
        if matches!(evidence["status"].as_str(), Some("TIMEOUT" | "UNSUPPORTED")) {
            result["status"] = evidence["status"].take();
        }
        if let Some(duration) = evidence.get("proof_checking_ms") {
            result["proof_checking_ms"] = duration.clone();
        }
        return Err(error);
    }
    let bytes = serde_json::to_vec_pretty(&certificate).map_err(|error| error.to_string())?;
    if bytes.len() > CERTIFICATE_BYTES {
        return Err("certificate exceeds its 2 MiB replay budget".into());
    }
    write_new(path, &bytes)?;
    evidence["proof_artifacts"][0]["path"] = json!(path);
    *result = evidence;
    Ok(())
}

#[derive(Clone, Copy)]
enum Theorem {
    Bitwise,
    Guard,
    Swap,
    BatchEntry,
    BatchEffects,
    DataProps,
    ArrayCallbacks,
    ArrayForward,
    Order,
    Paths,
    UnicodeScan,
    Reaction,
    AsyncExit,
    Join,
    RoleQueries,
    SubtreeQueries,
    ListQueries,
    ListVisits,
    AsciiLetters,
    UnicodeRuns,
    UnicodeMatches,
    RangeWrite,
    PackageResolution,
    Package,
    Initialization,
    ClosedBinding,
    GuardedCalls,
    EsmLinks,
    Discard,
    SearchParam,
    QueryLoader,
    Callback,
}

fn describe_callback(result: &mut Json) -> (&'static str, Json) {
    result["scope"] =
        json!("Ordinary callback completion over shared body outcomes and an adaptive caller");
    result["semantic_model"] = json!("callback-completion-v1");
    result["evidence_kind"] = json!("lean-callback-completion");
    result["input_domain"] = json!(["abstract-callback-history"]);
    result["observable_equivalence"] =
        json!("same results, exceptions, states and traces through any finite invocation prefix");
    result["limitations"] = json!([
        "Abstract theorem only. Shared prefix behavior and pure undefined lookup assumed. No source, closure, scheduling or application proof."
    ]);
    ("Parity.Callback.sameHistory", json!([]))
}

fn describe_reaction(result: &mut Json) -> (&'static str, Json) {
    result["scope"] =
        json!("Nested operations and their ordered continuations under shared transitions");
    result["semantic_model"] = json!("promise-reaction-v1");
    result["evidence_kind"] = json!("lean-promise-reaction");
    result["input_domain"] = json!(["abstract-promise-operations"]);
    result["observable_equivalence"] =
        json!("Same result, abrupt completion or suspension and state including recorded effects");
    result["limitations"] = json!([
        "Equal operands and operation lists required. Source correspondence, SMT encoding and host scheduling are outside the theorem."
    ]);
    ("Parity.Reaction.sound", json!([]))
}

fn describe_async_exit(result: &mut Json) -> (&'static str, Json) {
    result["scope"] =
        json!("Nested Await evaluation and sequential resumption under a shared transition");
    result["semantic_model"] = json!("async-exit-v1");
    result["evidence_kind"] = json!("lean-async-exit");
    result["input_domain"] = json!(["abstract-await-transitions"]);
    result["observable_equivalence"] = json!(
        "Same resolve or reject request or suspension and final state including recorded effects"
    );
    result["limitations"] = json!([
        "Equal initial values, exits and await counts. Assumes the same transition for each value and state. No source, solver or host correspondence proof."
    ]);
    ("Parity.AsyncExit.sound", json!([]))
}

fn describe_join(result: &mut Json) -> (&'static str, Json) {
    result["scope"] = json!(
        "Abstract successful promise groups with aligned readiness and one extra reaction per migrated chain"
    );
    result["semantic_model"] = json!("join-forecast-v1");
    result["evidence_kind"] = json!("lean-join-forecast");
    result["input_domain"] = json!(["abstract-fulfillment-rounds"]);
    result["observable_equivalence"] = json!(
        "candidate resume round equals the threshold forecast computed from the original schedule"
    );
    result["limitations"] = json!([
        "Forecast accuracy only. The original and candidate may resume in different rounds. No engine, source or application equivalence."
    ]);
    ("Parity.Join.sameForecast", json!(["propext"]))
}

fn describe_roles(result: &mut Json) -> (&'static str, Json) {
    result["scope"] = json!(
        "Universal role membership over two independent sets of one or two possible single-role assignments"
    );
    result["semantic_model"] = json!("role-queries-v1");
    result["evidence_kind"] = json!("lean-role-queries");
    result["input_domain"] = json!(["abstract-role-choices"]);
    result["observable_equivalence"] = json!(
        "Correct classification of agreement for every role query, disagreement for some query, or dependence on the choices"
    );
    result["limitations"] = json!([
        "Abstract classifier only. HTML mappings, Testing Library correspondence, mounting, JSX extraction and application behavior are outside the proof."
    ]);
    ("Parity.RoleQueries.sound", json!([]))
}

fn describe_subtrees(result: &mut Json) -> (&'static str, Json) {
    result["scope"] = json!(
        "All finite lists of paired abstract host role sequences and all finite query vocabularies"
    );
    result["semantic_model"] = json!("subtree-queries-v1");
    result["evidence_kind"] = json!("lean-subtree-queries");
    result["input_domain"] = json!(["abstract-subtree-samples"]);
    result["observable_equivalence"] = json!(
        "Uniform equality or uniform inequality of the lengths of role query results across all samples"
    );
    result["limitations"] = json!([
        "Abstract counts only. No proof of extraction, role mapping, switch coverage, Rust implementation, mounting or application behavior."
    ]);
    ("Parity.SubtreeQueries.sound", json!([]))
}

fn describe_lists(result: &mut Json) -> (&'static str, Json) {
    result["scope"] = json!(
        "All finite lists of paired count patterns with bounded fixed terms and arbitrary natural visit counts"
    );
    result["semantic_model"] = json!("list-queries-v1");
    result["evidence_kind"] = json!("lean-list-queries");
    result["input_domain"] = json!(["abstract-list-patterns"]);
    result["observable_equivalence"] = json!(
        "Exact shared visit counts giving equal recursively accumulated totals for every query"
    );
    result["limitations"] = json!([
        "Abstract repetition only. No proof of JSX extraction, mapping, equal visit counts, Rust implementation, mounting or application behavior."
    ]);
    ("Parity.ListQueries.sound", json!([]))
}

fn describe_visits(result: &mut Json) -> (&'static str, Json) {
    result["scope"] = json!(
        "All pairs of finite index presence sequences with independent fixed and per-item counts"
    );
    result["semantic_model"] = json!("list-visits-v1");
    result["evidence_kind"] = json!("lean-list-visits");
    result["input_domain"] = json!(["abstract-presence-sequences"]);
    result["observable_equivalence"] = json!(
        "Counting present indices by length minus holes gives the same comparison as visiting each present slot"
    );
    result["limitations"] = json!([
        "Abstract sparse iteration only. No proof of extraction, receiver stability, intrinsics, JSX mapping, Rust implementation or application behavior."
    ]);
    ("Parity.ListVisits.sound", json!([]))
}

fn describe_letters(result: &mut Json) -> (&'static str, Json) {
    result["scope"] =
        json!("Legacy ASCII ignore-case and explicit ASCII letter scans over UTF-16 units");
    result["semantic_model"] = json!("ascii-letters-v1");
    result["evidence_kind"] = json!("lean-ascii-letters");
    result["input_domain"] = json!(["utf16-unit-sequences"]);
    result["observable_equivalence"] = json!("same ordered matched letters and UTF-16 offsets");
    result["limitations"] = json!([
        "Abstract scans only. ECMAScript correspondence, literal recognition, intrinsic dispatch, callback effects and application behavior remain outside the proof."
    ]);
    (
        "Parity.AsciiLetters.sameTrace",
        json!(["propext", "Classical.choice", "Quot.sound"]),
    )
}

fn describe_runs(result: &mut Json) -> (&'static str, Json) {
    result["scope"] = json!(
        "Greedy maximal runs on classified UTF-16 units with every surrogate and pair accepted"
    );
    result["semantic_model"] = json!("unicode-runs-v1");
    result["evidence_kind"] = json!("lean-unicode-runs");
    result["input_domain"] = json!(["classified-utf16-units"]);
    result["observable_equivalence"] = json!("same sequence of half-open UTF-16 match ranges");
    result["limitations"] = json!([
        "Abstract scanners only. Regex recognition, classification, ECMAScript correspondence, intrinsic dispatch and application behavior remain outside the proof."
    ]);
    ("Parity.UnicodeRuns.sameRuns", json!([]))
}

fn describe_matches(result: &mut Json) -> (&'static str, Json) {
    result["scope"] = json!(
        "Non-overlapping match sequences over shared nonempty attempts with surrogate pairs blocked"
    );
    result["semantic_model"] = json!("unicode-matches-v1");
    result["evidence_kind"] = json!("lean-unicode-matches");
    result["input_domain"] = json!(["abstract-match-attempts"]);
    result["observable_equivalence"] =
        json!("same ordered UTF-16 start and end offsets and payloads");
    result["limitations"] = json!([
        "Abstract scan only. Equal attempts assumed. No proof of regex translation, intrinsic dispatch, substitution, source or application behavior."
    ]);
    ("Parity.UnicodeMatches.sameMatches", json!([]))
}

fn describe_scan(result: &mut Json) -> (&'static str, Json) {
    result["scope"] = json!(
        "First-match search over single units and surrogate pairs with a shared nonempty matcher on non-surrogate runs"
    );
    result["semantic_model"] = json!("unicode-scan-v1");
    result["evidence_kind"] = json!("lean-unicode-scan");
    result["input_domain"] = json!(["abstract-unicode-cells"]);
    result["observable_equivalence"] =
        json!("same first result at the same UTF-16 offset or no match");
    result["limitations"] = json!([
        "Abstract search only. Regex syntax, matcher correspondence, intrinsics, source pairing and coercions are outside the proof."
    ]);
    ("Parity.UnicodeScan.sameFirstMatch", json!([]))
}

fn describe_guard(result: &mut Json, swap: bool) -> (&'static str, Json) {
    result["input_domain"] = json!(["evaluation-outcome"]);
    result["observable_equivalence"] =
        json!("same branch, state, trace and abrupt or divergent outcome");
    result["limitations"] = json!([
        "Abstract theorem only. Oxc translation, JavaScript semantics and source correspondence are outside the proof."
    ]);
    if swap {
        result["scope"] = json!("Strict comparison complement with exchanged continuations");
        result["semantic_model"] = json!("strict-swap-v1");
        result["evidence_kind"] = json!("lean-strict-swap");
        ("Parity.StrictSwap.exchange", json!([]))
    } else {
        result["scope"] = json!("Double negation of a shared evaluation in boolean context");
        result["semantic_model"] = json!("guard-completion-v1");
        result["evidence_kind"] = json!("lean-jsx-guard");
        ("Parity.Guard.doubleNegation", json!([]))
    }
}

fn describe_effects(result: &mut Json) -> (&'static str, Json) {
    result["scope"] = json!("Abstract effect traces for a shared finite sequence of setups");
    result["semantic_model"] = json!("batch-effect-schedules-v1");
    result["evidence_kind"] = json!("lean-batch-effects");
    result["input_domain"] = json!(["effect-sequence"]);
    result["observable_equivalence"] =
        json!("Per-setup traces agree exactly when no active setup has immediate cleanup.");
    result["limitations"] = json!([
        "Abstract theorem only. Oxc translation, JavaScript semantics and source correspondence are outside the proof."
    ]);
    ("Parity.BatchEffects.schedules", json!([]))
}

fn describe_search_param(result: &mut Json) -> (&'static str, Json) {
    result["scope"] =
        json!("Abstract query buckets with a shared observation of return or index read");
    result["semantic_model"] = json!("search-param-v1");
    result["evidence_kind"] = json!("lean-search-param");
    result["input_domain"] = json!(["abstract-query-values"]);
    result["observable_equivalence"] =
        json!("same action for zero, one or multiple UTF-16 values of one query key");
    result["limitations"] = json!([
        "Abstract theorem only. Shared array lookup and standard array classification assumed. No proof of source correspondence, framework delivery or consumer code."
    ]);
    ("Parity.SearchParam.query", json!([]))
}

fn describe_query_loader(result: &mut Json) -> (&'static str, Json) {
    result["scope"] = json!(
        "Abstract asynchronous loader simulation with related initial states and matching steps"
    );
    result["semantic_model"] = json!("query-loader-v1");
    result["evidence_kind"] = json!("lean-query-loader");
    result["input_domain"] = json!(["abstract-loader-traces"]);
    result["observable_equivalence"] = json!(
        "same request trace and optional outcome for every finite sequence of corresponding replies"
    );
    result["limitations"] = json!([
        "Abstract theorem only. Assumes the client relation and step simulation. No proof of source correspondence, scheduling or service semantics."
    ]);
    ("Parity.QueryLoader.sameTrace", json!([]))
}

fn describe_package_resolution(result: &mut Json) -> (&'static str, Json) {
    result["scope"] = json!(
        "Ordered conditional exports with a common fallback and a fixed winning subpath rule"
    );
    result["semantic_model"] = json!("package-resolution-v1");
    result["evidence_kind"] = json!("lean-package-resolution");
    result["input_domain"] = json!(["abstract-package-resolution"]);
    result["observable_equivalence"] = json!(
        "same result for every shared set of active conditions given agreement at all targets"
    );
    result["limitations"] = json!([
        "Assumes the same ordered manifest, correct path inversion and agreement for each target. Excludes parsing, pattern priority, runtime loaders and source correspondence."
    ]);
    ("Parity.PackageResolution.sameEntry", json!([]))
}

fn describe_package(result: &mut Json) -> (&'static str, Json) {
    result["scope"] = json!("Public entry schedules with corresponding private module actions");
    result["semantic_model"] = json!("package-entries-v1");
    result["evidence_kind"] = json!("lean-package-entries");
    result["input_domain"] = json!(["abstract-package-entries"]);
    result["observable_equivalence"] = json!(
        "same public observations for aligned schedules including abrupt outcomes and divergence"
    );
    result["limitations"] = json!([
        "Abstract simulation theorem only. Assumes action correspondence and agreement of observations on related states. No source or host proof."
    ]);
    ("Parity.Package.entries", json!([]))
}

fn describe_initialization(result: &mut Json) -> (&'static str, Json) {
    result["scope"] = json!("Fresh synchronous dependency forests with shared module actions");
    result["semantic_model"] = json!("initialization-v1");
    result["evidence_kind"] = json!("lean-initialization");
    result["input_domain"] = json!(["abstract-module-forests"]);
    result["observable_equivalence"] =
        json!("same state, abrupt outcome or divergence trace under equal projected schedules");
    result["limitations"] = json!([
        "Abstract schedule theorem only. Assumes inert steps and corresponding actions. No source, linking, host or application proof."
    ]);
    ("Parity.Initialization.equivalent", json!([]))
}

fn describe_closed_binding(result: &mut Json) -> (&'static str, Json) {
    result["scope"] = json!("Abstract binding of a fresh object covering every required own key");
    result["semantic_model"] = json!("closed-binding-v1");
    result["evidence_kind"] = json!("lean-closed-binding");
    result["input_domain"] = json!(["abstract-closed-binding"]);
    result["observable_equivalence"] = json!(
        "same stopped evaluation or read-only continuation over field values and ordered rest"
    );
    result["limitations"] = json!([
        "Assumes exhaustive calls, equal argument evaluation, fresh own data properties and a common read-only continuation. Does not verify source lowering or JavaScript engine behavior."
    ]);
    ("Parity.ClosedBinding.relocation", json!([]))
}

fn describe_guarded_calls(result: &mut Json) -> (&'static str, Json) {
    result["scope"] = json!("Abstract call paths from primitive literals and guarded inputs");
    result["semantic_model"] = json!("guarded-calls-v1");
    result["evidence_kind"] = json!("lean-guarded-calls");
    result["input_domain"] = json!(["abstract-guarded-calls"]);
    result["observable_equivalence"] =
        json!("same outcome after eliminating a repeated type test on a preserved argument");
    result["limitations"] = json!([
        "Abstract theorem only. Assumes exhaustive paths, correct primitive tags and value preservation during forwarding. No source or host proof."
    ]);
    ("Parity.GuardedCalls.sameBranch", json!([]))
}

fn describe_links(result: &mut Json) -> (&'static str, Json) {
    result["scope"] = json!("Abstract ordered static module requests and binding records");
    result["semantic_model"] = json!("esm-links-v1");
    result["evidence_kind"] = json!("lean-esm-links");
    result["input_domain"] = json!(["abstract-module-records"]);
    result["observable_equivalence"] = json!(
        "same linking state or abrupt result for shared loading, resolution and import actions"
    );
    result["limitations"] = json!([
        "Abstract theorem only. Assumes corresponding module identities and operations. No parser, source translation, host or application proof."
    ]);
    ("Parity.EsmLinks.sameLink", json!([]))
}

fn describe_discard(result: &mut Json) -> (&'static str, Json) {
    result["scope"] =
        json!("Private calls with identical recursive bodies and discarded normal results");
    result["semantic_model"] = json!("discarded-returns-v1");
    result["evidence_kind"] = json!("lean-discarded-returns");
    result["input_domain"] = json!(["abstract-discarded-calls"]);
    result["observable_equivalence"] = json!(
        "same discarded completions, exceptions, states and traces at every finite call depth"
    );
    result["limitations"] = json!([
        "Abstract theorem only. Shared bodies, inert parameter reads and discarded results assumed. No source correspondence or termination proof."
    ]);
    ("Parity.Discard.sameCalls", json!([]))
}

fn describe_props(result: &mut Json) -> (&'static str, Json) {
    result["scope"] = json!("Read-only continuations of abstract data bindings");
    result["semantic_model"] = json!("data-props-v1");
    result["evidence_kind"] = json!("lean-data-props");
    result["input_domain"] = json!(["data-object"]);
    result["observable_equivalence"] =
        json!("Binding values and ordered rest entries agree for either writability choice.");
    result["limitations"] = json!([
        "Abstract theorem only. Oxc translation, JavaScript semantics and source correspondence are outside the proof."
    ]);
    ("Parity.DataProps.relocation", json!([]))
}

fn describe_arrays(result: &mut Json) -> (&'static str, Json) {
    result["scope"] = json!("Adaptive array callback sequences with a stable unary target");
    result["semantic_model"] = json!("array-callbacks-v1");
    result["evidence_kind"] = json!("lean-array-callbacks");
    result["input_domain"] = json!(["array-driver"]);
    result["observable_equivalence"] = json!(
        "Direct and forwarded calls preserve results, state and event traces for a shared abstract driver."
    );
    result["limitations"] = json!([
        "Abstract theorem only. Oxc translation, JavaScript semantics and source correspondence are outside the proof."
    ]);
    ("Parity.ArrayCallbacks.forwarding", json!([]))
}

fn describe_forward(result: &mut Json) -> (&'static str, Json) {
    result["scope"] = json!("Stable argument reads before or after a shared effectful lookup");
    result["semantic_model"] = json!("array-forward-v1");
    result["evidence_kind"] = json!("lean-array-forward");
    result["input_domain"] = json!(["stable-argument"]);
    result["observable_equivalence"] = json!(
        "Reading a total stable argument before lookup preserves normal results, abrupt completion, divergence, state and event traces."
    );
    result["limitations"] = json!([
        "Abstract theorem only. Oxc translation, JavaScript semantics and source correspondence are outside the proof."
    ]);
    ("Parity.ArrayForward.forwarding", json!([]))
}

fn describe_theorem(selected: Theorem, result: &mut Json) -> (&'static str, Json) {
    match selected {
        Theorem::RangeWrite => {
            result["scope"] = json!(
                "Abstract range value predictor compared to two independent storage locations"
            );
            result["semantic_model"] = json!("range-write-v1");
            result["evidence_kind"] = json!("lean-range-write");
            result["input_domain"] = json!(["abstract-range-history"]);
            result["observable_equivalence"] = json!(
                "same readings after every write in any finite sequence for a fixed owner and target"
            );
            result["limitations"] = json!([
                "Predictor correctness only. No equivalence of the two owners, source binding, browser semantics or scheduling guarantee."
            ]);
            ("Parity.RangeWrite.traceCorrect", json!([]))
        }
        Theorem::PackageResolution => describe_package_resolution(result),
        Theorem::Package => describe_package(result),
        Theorem::Initialization => describe_initialization(result),
        Theorem::ClosedBinding => describe_closed_binding(result),
        Theorem::GuardedCalls => describe_guarded_calls(result),
        Theorem::EsmLinks => describe_links(result),
        Theorem::Discard => describe_discard(result),
        Theorem::SearchParam => describe_search_param(result),
        Theorem::QueryLoader => describe_query_loader(result),
        Theorem::Callback => describe_callback(result),
        Theorem::Reaction => describe_reaction(result),
        Theorem::AsyncExit => describe_async_exit(result),
        Theorem::Join => describe_join(result),
        Theorem::RoleQueries => describe_roles(result),
        Theorem::SubtreeQueries => describe_subtrees(result),
        Theorem::ListQueries => describe_lists(result),
        Theorem::ListVisits => describe_visits(result),
        Theorem::AsciiLetters => describe_letters(result),
        Theorem::UnicodeRuns => describe_runs(result),
        Theorem::UnicodeMatches => describe_matches(result),
        Theorem::UnicodeScan => describe_scan(result),
        Theorem::Paths => {
            result["scope"] =
                json!("Ordered operand evaluation with pointwise equal visit guards and decisions");
            result["semantic_model"] = json!("guarded-paths-v1");
            result["evidence_kind"] = json!("lean-jsx-paths");
            result["input_domain"] = json!(["guarded-program"]);
            result["observable_equivalence"] =
                json!("same branch and final state or same stopping outcome");
            result["limitations"] = json!([
                "Abstract theorem only. Shared steps and order assumed. Source lowering, guard construction and SMT discharge are outside the proof."
            ]);
            ("Parity.Paths.preserve", json!([]))
        }
        Theorem::Order => {
            result["scope"] =
                json!("Numeric comparison decisions on the six abstract order positions");
            result["semantic_model"] = json!("numeric-order-v1");
            result["evidence_kind"] = json!("lean-jsx-order");
            result["input_domain"] = json!(["order-position"]);
            result["observable_equivalence"] =
                json!("rank comparison agrees with the abstract relational decision");
            result["limitations"] = json!([
                "Abstract theorem only. Source pairing, conversion, concrete classification and SMT encoding are outside the proof."
            ]);
            ("Parity.NumericOrder.partitionCorrect", json!([]))
        }
        Theorem::Guard | Theorem::Swap => describe_guard(result, matches!(selected, Theorem::Swap)),
        Theorem::BatchEntry => {
            result["scope"] = json!("Batch entry forecast versus abstract schedule execution");
            result["semantic_model"] = json!("batch-forecast-v1");
            result["evidence_kind"] = json!("lean-batch-forecast");
            result["input_domain"] = json!(["batch-schedule"]);
            result["observable_equivalence"] = json!(
                "Forecast equals the ordered trace pair for every finite delay. The two traces differ."
            );
            result["limitations"] = json!([
                "Abstract theorem only. Oxc translation, JavaScript semantics and source correspondence are outside the proof."
            ]);
            ("Parity.BatchEntry.traces", json!([]))
        }
        Theorem::BatchEffects => describe_effects(result),
        Theorem::DataProps => describe_props(result),
        Theorem::ArrayCallbacks => describe_arrays(result),
        Theorem::ArrayForward => describe_forward(result),
        Theorem::Bitwise => {
            result["scope"] = json!("32-bit bitvector theorem only; not a source-code theorem");
            result["semantic_model"] = json!("bitvector32-v1");
            result["evidence_kind"] = json!("lean-bitvector");
            result["input_domain"] = json!(["bitvector32", "bitvector32"]);
            result["observable_equivalence"] = json!("equality of 32-bit result vectors");
            result["limitations"] = json!(["no source binding or JavaScript number semantics"]);
            (
                "Parity.bitwise_equivalence",
                json!(["propext", "Quot.sound"]),
            )
        }
    }
}

fn theorem(path: &str, selected: Theorem, result: &mut Json) -> Result<(), String> {
    let (script, expected) = match selected {
        Theorem::RangeWrite => (RANGE_WRITE, RANGE_WRITE_AUDIT),
        Theorem::PackageResolution => (PACKAGE_RESOLUTION, PACKAGE_RESOLUTION_AUDIT),
        Theorem::Package => (PACKAGE, PACKAGE_AUDIT),
        Theorem::Initialization => (INITIALIZATION, INITIALIZATION_AUDIT),
        Theorem::ClosedBinding => (CLOSED_BINDING, CLOSED_BINDING_AUDIT),
        Theorem::GuardedCalls => (GUARDED_CALLS, GUARDED_CALLS_AUDIT),
        Theorem::EsmLinks => (ESM_LINKS, ESM_LINKS_AUDIT),
        Theorem::Discard => (DISCARD, DISCARD_AUDIT),
        Theorem::SearchParam => (SEARCH_PARAM, SEARCH_PARAM_AUDIT),
        Theorem::QueryLoader => (QUERY_LOADER, QUERY_LOADER_AUDIT),
        Theorem::Callback => (CALLBACK, CALLBACK_AUDIT),
        Theorem::Reaction => (REACTION, REACTION_AUDIT),
        Theorem::AsyncExit => (ASYNC_EXIT, ASYNC_EXIT_AUDIT),
        Theorem::Join => (JOIN, JOIN_AUDIT),
        Theorem::RoleQueries => (ROLE_QUERIES, ROLE_QUERIES_AUDIT),
        Theorem::SubtreeQueries => (SUBTREE_QUERIES, SUBTREE_QUERIES_AUDIT),
        Theorem::ListQueries => (LIST_QUERIES, LIST_QUERIES_AUDIT),
        Theorem::ListVisits => (LIST_VISITS, LIST_VISITS_AUDIT),
        Theorem::AsciiLetters => (ASCII_LETTERS, ASCII_LETTERS_AUDIT),
        Theorem::UnicodeRuns => (UNICODE_RUNS, UNICODE_RUNS_AUDIT),
        Theorem::UnicodeMatches => (UNICODE_MATCHES, UNICODE_MATCHES_AUDIT),
        Theorem::UnicodeScan => (UNICODE_SCAN, UNICODE_SCAN_AUDIT),
        Theorem::Bitwise => (LEGACY, LEGACY_AUDIT),
        Theorem::Guard => (JSX_GUARD, JSX_GUARD_AUDIT),
        Theorem::Swap => (STRICT_SWAP, STRICT_SWAP_AUDIT),
        Theorem::BatchEntry => (BATCH_ENTRY, BATCH_ENTRY_AUDIT),
        Theorem::BatchEffects => (BATCH_EFFECTS, BATCH_EFFECTS_AUDIT),
        Theorem::DataProps => (DATA_PROPS, DATA_PROPS_AUDIT),
        Theorem::ArrayCallbacks => (ARRAY_CALLBACKS, ARRAY_CALLBACKS_AUDIT),
        Theorem::ArrayForward => (ARRAY_FORWARD, ARRAY_FORWARD_AUDIT),
        Theorem::Paths => (JSX_PATHS, JSX_PATHS_AUDIT),
        Theorem::Order => (JSX_ORDER, JSX_ORDER_AUDIT),
    };
    let installed = pinned_lean()?;
    result["resource_budget"] =
        json!({"proof_process_seconds":20,"lean_memory_mb":2048,"tool_version_process_seconds":2});
    let start = Instant::now();
    let output = run_lean(script)?;
    result["proof_checking_ms"] = json!(start.elapsed().as_secs_f64() * 1000.0);
    if output.status.code() == Some(124) {
        result["status"] = json!("TIMEOUT");
        return Err("Lean process exceeded its 20-second deadline".into());
    }
    audit(&output, expected)?;
    result["status"] = json!("PROVEN_EQUIVALENT");
    let (name, axioms) = describe_theorem(selected, result);
    result["trusted_computing_base"] = json!([
        "Lean 4.36.0 kernel and approved standard axioms",
        "embedded theorem byte check and dependency audit",
        "toolchain and operating system"
    ]);
    result["tool_versions"]["lean"] = json!(installed);
    if let Some(object) = result.as_object_mut() {
        object.remove("source_mode");
        object.remove("specification");
    }
    result["proof_artifacts"] = json!([{"path":path,"theorem":name,"axioms":axioms,"lean":installed,"sha256":sha256(script.as_bytes())}]);
    Ok(())
}

pub(crate) fn verify(args: &[String], result: &mut Json) -> Result<(), String> {
    if args.len() < 2 {
        return Err("usage: parity verify-proof model.json (--choice | --panel | --resource) [--emit-lean fresh.lean]; parity verify-proof <certificate.json|Bitwise.lean|JsxGuard.lean|StrictSwap.lean|BatchEntry.lean|BatchEffects.lean|PackageResolution.lean|ClosedBinding.lean|DataProps.lean|ArrayCallbacks.lean|ArrayForward.lean|JsxOrder.lean|JsxPaths.lean|UnicodeScan.lean|UnicodeMatches.lean|UnicodeRuns.lean|AsciiLetters.lean|RoleQueries.lean|SubtreeQueries.lean|ListQueries.lean|ListVisits.lean|Discard.lean|SearchParam.lean|QueryLoader.lean|Callback.lean|Reaction.lean|AsyncExit.lean|Join.lean|RangeWrite.lean> [--original source.ts --candidate source.ts] [--emit-lean fresh.lean]".into());
    }
    let bytes = read_bounded(&args[1], CERTIFICATE_BYTES as u64)?;
    if args
        .get(2)
        .is_some_and(|flag| matches!(flag.as_str(), "--choice" | "--panel" | "--resource"))
    {
        return choice::verify(args, &bytes, result);
    }
    let selected = match bytes.as_str() {
        LEGACY => Some(Theorem::Bitwise),
        RANGE_WRITE => Some(Theorem::RangeWrite),
        PACKAGE_RESOLUTION => Some(Theorem::PackageResolution),
        PACKAGE => Some(Theorem::Package),
        INITIALIZATION => Some(Theorem::Initialization),
        CLOSED_BINDING => Some(Theorem::ClosedBinding),
        GUARDED_CALLS => Some(Theorem::GuardedCalls),
        ESM_LINKS => Some(Theorem::EsmLinks),
        DISCARD => Some(Theorem::Discard),
        SEARCH_PARAM => Some(Theorem::SearchParam),
        QUERY_LOADER => Some(Theorem::QueryLoader),
        CALLBACK => Some(Theorem::Callback),
        REACTION => Some(Theorem::Reaction),
        ASYNC_EXIT => Some(Theorem::AsyncExit),
        JOIN => Some(Theorem::Join),
        ROLE_QUERIES => Some(Theorem::RoleQueries),
        SUBTREE_QUERIES => Some(Theorem::SubtreeQueries),
        LIST_QUERIES => Some(Theorem::ListQueries),
        LIST_VISITS => Some(Theorem::ListVisits),
        ASCII_LETTERS => Some(Theorem::AsciiLetters),
        UNICODE_RUNS => Some(Theorem::UnicodeRuns),
        UNICODE_MATCHES => Some(Theorem::UnicodeMatches),
        UNICODE_SCAN => Some(Theorem::UnicodeScan),
        JSX_GUARD => Some(Theorem::Guard),
        STRICT_SWAP => Some(Theorem::Swap),
        BATCH_ENTRY => Some(Theorem::BatchEntry),
        BATCH_EFFECTS => Some(Theorem::BatchEffects),
        DATA_PROPS => Some(Theorem::DataProps),
        ARRAY_CALLBACKS => Some(Theorem::ArrayCallbacks),
        ARRAY_FORWARD => Some(Theorem::ArrayForward),
        JSX_PATHS => Some(Theorem::Paths),
        JSX_ORDER => Some(Theorem::Order),
        _ => None,
    };
    if let Some(selected) = selected {
        if args.len() != 2 {
            return Err("source binding flags require a source-bound certificate".into());
        }
        return theorem(&args[1], selected, result);
    }
    let certificate: Certificate = serde_json::from_str(&bytes)
        .map_err(|error| format!("invalid restricted proof certificate: {error}"))?;
    certificate.validate()?;
    let mut original_bound = false;
    let mut candidate_bound = false;
    let mut export = None;
    for pair in args[2..].chunks(2) {
        if pair.len() != 2 || pair[1].is_empty() || pair[1].starts_with("--") {
            return Err("proof option requires a path".into());
        }
        let expected = match pair[0].as_str() {
            "--emit-lean" if export.is_none() => {
                export = Some(pair[1].as_str());
                continue;
            }
            "--original" if !original_bound => {
                original_bound = true;
                &certificate.original
            }
            "--candidate" if !candidate_bound => {
                candidate_bound = true;
                &certificate.candidate
            }
            _ => return Err(format!("unknown or duplicate proof option {}", pair[0])),
        };
        bind_source(&pair[1], expected)?;
    }
    if original_bound != candidate_bound {
        return Err("provide both --original and --candidate to bind current source files".into());
    }
    check(&certificate, export, result)?;
    result["proof_artifacts"][0]["path"] = json!(args[1]);
    result["current_sources_checked"] = json!(original_bound && candidate_bound);
    Ok(())
}

fn bind_source(path: &str, expected: &SourceBinding) -> Result<(), String> {
    if read_bounded(path, 65_536)? != expected.text || language(path)? != expected.language {
        return Err(format!("certificate does not match current source {path}"));
    }
    Ok(())
}

pub(crate) fn pinned_lean() -> Result<String, String> {
    let installed = version("lean", &["--version"]);
    if !installed.starts_with("Lean (version 4.36.0,") {
        return Err("certificate requires the pinned Lean 4.36.0 toolchain".into());
    }
    Ok(installed)
}

fn check(certificate: &Certificate, export: Option<&str>, result: &mut Json) -> Result<(), String> {
    let script = certificate.lean_obligation()?;
    let installed = check_script(std::slice::from_ref(certificate), false, &script, result)?;
    let identity = certificate.identity()?;
    if let Some(path) = export {
        write_new(path, script.as_bytes())?;
        result["obligations"] = json!([{"lean":path}]);
    }
    describe(
        certificate,
        &identity,
        &sha256(script.as_bytes()),
        "Parity.Certificate",
        result,
    );
    result["tool_versions"]["lean"] = json!(installed);
    result["status"] = json!("PROVEN_EQUIVALENT");
    Ok(())
}

fn check_script(
    certificates: &[Certificate],
    numbered: bool,
    script: &str,
    result: &mut Json,
) -> Result<String, String> {
    let installed = pinned_lean()?;
    let start = Instant::now();
    let output = run_lean(script)?;
    result["proof_checking_ms"] = json!(start.elapsed().as_secs_f64() * 1000.0);
    if output.status.code() == Some(124) {
        result["status"] = json!("TIMEOUT");
        return Err("Lean process exceeded its 20-second deadline".into());
    }
    if output.status.code() == Some(1) {
        let diagnostics = String::from_utf8_lossy(&output.stdout);
        for (index, certificate) in certificates.iter().enumerate() {
            let suffix = if numbered {
                index.to_string()
            } else {
                String::new()
            };
            for side in ["original", "candidate"] {
                let marker = format!(
                    "error: PARITY_UNSUPPORTED_{}{suffix}",
                    side.to_ascii_uppercase()
                );
                if diagnostics.lines().any(|line| line.ends_with(&marker)) {
                    result["status"] = json!("UNSUPPORTED");
                    let grammar = if certificate.is_boolean() {
                        "boolean"
                    } else if certificate.is_guarded() {
                        "guarded numeric"
                    } else {
                        "bitwise"
                    };
                    return Err(format!(
                        "certificate {index}: {side} outside the Lean {grammar} source grammar or parser budget"
                    ));
                }
            }
        }
    }
    audit(&output, &expected_audit(certificates, numbered))?;
    Ok(installed)
}

fn describe(
    certificate: &Certificate,
    identity: &str,
    digest: &str,
    namespace: &str,
    result: &mut Json,
) {
    let boolean = certificate.is_boolean();
    let (kind, model, correctness, theorem, domain) = if certificate.is_modeled() {
        let correctness = if certificate.is_guarded() {
            "Parity.Primitive.guarded_correct"
        } else {
            "Parity.Primitive.translation_correct"
        };
        (
            "lean-primitive-source",
            "primitive-source-v1",
            correctness,
            "checkedModeled",
            crate::MODELED_INPUTS,
        )
    } else if boolean {
        (
            "lean-boolean-source",
            "boolean-source-v1",
            "Parity.Boolean.translation_correct",
            "checked",
            "exact arity and declared primitive boolean domains",
        )
    } else if certificate.is_guarded() {
        (
            "lean-guarded-source",
            "guarded-source-v1",
            "Parity.Guarded.translation_correct",
            "checked",
            "exact arity and declared primitive boolean then number domains",
        )
    } else {
        (
            "lean-bitwise-source",
            "bitwise-source-v1",
            "Parity.Source.translation_correct",
            "checkedOutput",
            "exact arity and declared primitive number domains",
        )
    };
    result["source_languages"] = json!([
        certificate.original.language,
        certificate.candidate.language
    ]);
    result["evidence_kind"] = json!(kind);
    result["translation_validation"] = json!({
        "model":model, "sha256":certificate.translation_sha256,
        "original":format!("{namespace}.originalTranslation"),
        "candidate":format!("{namespace}.candidateTranslation"), "correctness":correctness
    });
    describe_scope(certificate, result);
    result["semantic_model"] = json!(certificate.model);
    result["input_domain"] = json!(certificate.domains);
    result["assumptions"] = json!([domain, "isolated pure function semantics at exact arity"]);
    let mut trusted = vec![
        "Oxc strict-module validity and early errors; correspondence of the restricted Lean grammar and interpreter to JS/TS",
        "certificate validation, source byte and language binding, and closed obligation renderer",
        "Lean 4.36.0 kernel and approved standard axioms",
        "toolchain and operating system",
    ];
    let mut axioms = vec!["propext", "Quot.sound"];
    if !boolean {
        if certificate.is_bitwise() {
            axioms.insert(1, "Classical.choice");
        }
        trusted.push("audited binary64 decoder and dyadic semantics correspondence to ECMAScript");
    }
    result["trusted_computing_base"] = json!(trusted);
    result["proof_artifacts"] = json!([{
        "format":certificate.format,"certificate_sha256":identity,"model_sha256":certificate.model_sha256,
        "specification_revision":certificate.specification_revision,"obligation_sha256":digest,
        "source_binding_sha256":certificate.source_binding_sha256,"original_sha256":certificate.original.sha256,
        "candidate_sha256":certificate.candidate.sha256,"theorem":format!("{namespace}.{theorem}"),
        "rule":certificate.rule,"axioms":axioms,"lean_version":certificate.lean_version
    }]);
    result["resource_budget"]["proof_process_seconds"] = json!(20);
    result["resource_budget"]["lean_memory_mb"] = json!(2048);
    result["resource_budget"]["proof_source_bytes"] = json!(PROOF_SOURCE_BYTES);
    result["resource_budget"]["proof_ir_depth"] = json!(48);
    result["resource_budget"]["certificate_bytes"] = json!(CERTIFICATE_BYTES);
}

fn describe_scope(certificate: &Certificate, result: &mut Json) {
    if certificate.is_boolean() {
        result["scope"] = json!(
            "same successful return for all primitive boolean assignments under the restricted Lean boolean grammar"
        );
        result["evidence"] =
            json!("Lean checked both translations and every case of the boolean return expression");
        result["limitations"] = json!([
            "pure boolean operations only",
            "certificate identity is not baseline approval or authorship"
        ]);
    } else if certificate.is_modeled() && certificate.is_guarded() {
        result["scope"] = json!(
            "same tagged return under the restricted guard swap grammar over every modeled input combination"
        );
        result["evidence"] = json!(
            "Lean checked both translations, truthiness, lazy branch selection and preservation of raw values"
        );
        result["limitations"] = json!([
            "one guard and two restricted arms",
            "certificate identity is not baseline approval or authorship"
        ]);
    } else if certificate.is_guarded() {
        result["scope"] = json!(
            "same successful numeric return for both values of the boolean guard and every binary64 input under the restricted Lean conditional grammar"
        );
        result["evidence"] =
            json!("Lean checked both byte translations and both branches of the guarded swap");
        result["limitations"] = json!([
            "one boolean guard and numeric arms only, no unique output encoding claim",
            "certificate identity is not baseline approval or authorship"
        ]);
    } else {
        result["output_encoding"] = json!({
            "model":"int32-to-binary64-v1", "sha256":sha256(output_model().as_bytes()),
            "exactness":"Parity.Output.encode_exact", "uniqueness":"Parity.Output.unique_bits",
            "roundtrip":"Parity.Output.exact_roundtrip"
        });
        result["scope"] = if certificate.is_modeled() {
            json!(
                "same return and unique binary64 output bits under the restricted Lean bitwise grammar over every modeled input combination"
            )
        } else {
            json!(
                "same successful return and unique binary64 result bits under the restricted Lean bitwise grammar for all binary64 inputs"
            )
        };
        result["evidence"] = json!(
            "Lean checked both byte-to-IR translations, semantics preservation, bitwise equivalence and exact signed 32-bit result encoding without Z3"
        );
        result["limitations"] = json!([
            "the binary64 output theorem covers signed 32-bit results only",
            "certificate identity is not baseline approval or authorship"
        ]);
    }
}
pub(crate) fn run_lean(script: &str) -> Result<std::process::Output, String> {
    let child = Command::new("timeout")
        .args(["20", "lean", "-M2048", "-T200000", "--stdin"])
        .env_remove("LEAN_PATH")
        .stdin(Stdio::piped())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped())
        .spawn()
        .map_err(|error| format!("cannot start Lean: {error}"))?;
    feed(child, script)
}
pub(crate) fn audit(output: &std::process::Output, expected: &str) -> Result<(), String> {
    let text = String::from_utf8_lossy(&output.stdout);
    if !output.status.success()
        || !output.stderr.is_empty()
        || !text.split_whitespace().eq(expected.split_whitespace())
    {
        return Err(format!(
            "Lean proof or dependency audit failed (exit {:?}): {text} {}",
            output.status.code(),
            String::from_utf8_lossy(&output.stderr)
        ));
    }
    Ok(())
}
pub(crate) fn read_bounded(path: &str, limit: u64) -> Result<String, String> {
    let mut text = String::new();
    fs::File::open(path)
        .map_err(|error| error.to_string())?
        .take(limit + 1)
        .read_to_string(&mut text)
        .map_err(|error| error.to_string())?;
    if text.len() as u64 > limit {
        return Err("proof/source artifact exceeds byte budget".into());
    }
    Ok(text)
}
