//! Fail-closed equivalence of a primitive, pure ECMAScript subset.
mod frontend;
mod semantics;
mod symbolic;
pub use frontend::lower;
pub use semantics::{Domain, Expr, Function, Value, counterexamples, evaluate};
pub use symbolic::obligation;
