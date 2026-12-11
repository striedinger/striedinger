//! Fail-closed equivalence of a primitive, pure ECMAScript subset.
mod certificate;
mod frontend;
mod semantics;
mod symbolic;
pub use certificate::{Certificate, SourceBinding, number_model, sha256};
pub use frontend::lower;
pub use semantics::{Domain, Expr, Function, Value, counterexamples, evaluate};
pub use symbolic::obligation;

/// Pinned ECMA-262 draft used for the semantic definitions and conformance corpus.
pub const ECMA262_REVISION: &str = "7cff4afe1dd8ee44d877de8dd7e6853f71cf1fd1";
