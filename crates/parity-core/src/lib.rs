//! Fail-closed equivalence of a primitive, pure ECMAScript subset.
mod certificate;
mod frontend;
mod semantics;
mod symbolic;
pub use certificate::{Certificate, SourceBinding, number_model, sha256};
pub use frontend::lower;
pub use semantics::{Domain, Expr, Function, Value, counterexamples, evaluate};
pub use symbolic::obligation;
