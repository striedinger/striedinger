//! Fail-closed equivalence of a primitive, pure ECMAScript subset.
mod certificate;
mod frontend;
mod semantics;
mod symbolic;
pub use certificate::{
    Certificate, MAX_BATCH_BYTES, MAX_PROOF_BATCH, PROOF_SOURCE_BYTES, SourceBinding, number_model,
    output_model, sha256,
};
pub use frontend::{
    Application, Comparison, Entry, Import, Intrinsics, Language, Layout, Lowered, ModuleSource,
    Path as RecordPath, ProjectFile, ProjectGraph, SYNTAX_BUDGET, Shape, Slot, lower,
    lower_comparison, lower_locals, lower_module, lower_records,
};
pub use semantics::{
    BinaryOp, Domain, Expr, Function, Label, UnaryOp, Value, counterexamples, evaluate,
};
pub use symbolic::obligation;

/// Pinned ECMA-262 draft used for the semantic definitions and conformance corpus.
pub const ECMA262_REVISION: &str = "7cff4afe1dd8ee44d877de8dd7e6853f71cf1fd1";
