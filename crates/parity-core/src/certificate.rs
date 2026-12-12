mod primitive;

use crate::{
    BinaryOp, Domain, ECMA262_REVISION, Expr, Function, Language, UnaryOp, Value, evaluate, lower,
};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fmt::Write;

const MODEL: &str = include_str!("../proofs/NumberBridge.lean");
const OUTPUT: &str = include_str!("../proofs/Output.lean");
const TRANSLATION: &str = include_str!("../proofs/Translation.lean");
const GUARDED: &str = include_str!("../proofs/Guarded.lean");
const GUARDED_VERSION: &str = "guarded-binary64-v1";
const BOOLEAN: &str = include_str!("../proofs/Boolean.lean");
const BOOL_VERSION: &str = "primitive-boolean-v1";
const BOOL_RULE: &str = "boolean-cases-v1";
/// Maximum number of source-bound certificates in a single kernel invocation.
pub const MAX_PROOF_BATCH: usize = 8;
/// Maximum combined Lean source size in bytes.
pub const MAX_BATCH_BYTES: usize = 512 * 1024;
const FORMAT: &str = "parity.certificate.v4";
/// Maximum bytes per source embedded in the kernel-checked parser obligation.
pub const PROOF_SOURCE_BYTES: usize = 512;
const MODEL_VERSION: &str = "binary64-bitwise-number-v2";

/// The exact audited Lean number model embedded in this build.
#[must_use]
pub fn number_model() -> &'static str {
    MODEL
}

/// The Lean codec and proofs appended to each source-bound obligation.
#[must_use]
pub fn output_model() -> &'static str {
    OUTPUT
}

/// Lowercase SHA-256 identity for source, semantic model and generated obligations.
#[must_use]
pub fn sha256(bytes: &[u8]) -> String {
    format!("{:x}", Sha256::digest(bytes))
}

/// Embedded source and its byte-level identity; no filesystem path is trusted from an artifact.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct SourceBinding {
    /// Strict-module grammar used for these exact bytes.
    pub language: Language,
    /// Exact UTF-8 source bytes, including annotations and whitespace.
    pub text: String,
    /// SHA-256 of those exact bytes.
    pub sha256: String,
}

/// Closed, replayable proof certificate. Every field is revalidated before Lean is invoked.
#[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(deny_unknown_fields)]
pub struct Certificate {
    /// Artifact protocol version.
    pub format: String,
    /// Formal semantic model version.
    pub model: String,
    /// Identity of the embedded Lean semantics, including its theorem library.
    pub model_sha256: String,
    /// Identity of the independent byte parser, source interpreter and translation theorem.
    pub translation_sha256: String,
    /// Exact ECMA-262 draft revision grounding the formal model.
    pub specification_revision: String,
    /// Approved proof rule selected by the checker.
    pub rule: String,
    /// Required Lean release.
    pub lean_version: String,
    /// Explicit runtime domain assumptions, in parameter order.
    pub domains: Vec<Domain>,
    /// Digest of the ordered grammar and source identities, independent of filesystem paths.
    pub source_binding_sha256: String,
    /// The behavioral baseline embedded in the certificate.
    pub original: SourceBinding,
    /// The replacement embedded in the certificate.
    pub candidate: SourceBinding,
    /// Exact lowered baseline IR.
    pub original_ir: Function,
    /// Exact lowered replacement IR.
    pub candidate_ir: Function,
}

impl Certificate {
    /// Construct a certificate for a supported bitwise, boolean or guarded equivalence.
    ///
    /// # Errors
    /// Rejects unsupported syntax, mismatched domains, unsupported IR or unmatched proof rules.
    pub fn build(
        original: &str,
        candidate: &str,
        languages: [Language; 2],
        domains: &[Domain],
    ) -> Result<Self, String> {
        let original_ir = lower(original, languages[0], false)?;
        let candidate_ir = lower(candidate, languages[1], false)?;
        if original_ir.arity != candidate_ir.arity
            || domains.len() != original_ir.arity
            || domains.is_empty()
        {
            return Err(
                "Lean certificates require matching arities of one to four arguments".into(),
            );
        }
        let (model, model_sha256, translation_sha256, rule) =
            Self::proof_model(original, candidate, &original_ir, &candidate_ir, domains)?;
        let original_hash = sha256(original.as_bytes());
        let candidate_hash = sha256(candidate.as_bytes());
        let binding = serde_json::to_vec(&(languages, &original_hash, &candidate_hash))
            .map_err(|error| error.to_string())?;
        Ok(Self {
            source_binding_sha256: sha256(&binding),
            format: FORMAT.into(),
            model: model.into(),
            model_sha256,
            translation_sha256,
            specification_revision: ECMA262_REVISION.into(),
            rule: rule.into(),
            lean_version: "4.36.0".into(),
            domains: domains.to_vec(),
            original: SourceBinding {
                language: languages[0],
                text: original.into(),
                sha256: original_hash,
            },
            candidate: SourceBinding {
                language: languages[1],
                text: candidate.into(),
                sha256: candidate_hash,
            },
            original_ir,
            candidate_ir,
        })
    }
    fn proof_model(
        original: &str,
        candidate: &str,
        original_ir: &Function,
        candidate_ir: &Function,
        domains: &[Domain],
    ) -> Result<(&'static str, String, String, &'static str), String> {
        let boolean = domains.iter().all(|d| *d == Domain::Boolean);
        let modeled = domains.iter().all(|d| *d == Domain::Modeled);
        let guarded = (modeled && matches!(original_ir.result, Expr::Select(..)))
            || matches!(domains, [Domain::Boolean, rest @ ..] if !rest.is_empty() && rest.iter().all(|d| *d == Domain::Number));
        if !modeled && !boolean && !guarded && domains.iter().any(|d| *d != Domain::Number) {
            return Err(
                "Lean certificates support the full modeled domain, numbers, booleans, or a boolean followed by numbers"
                    .into(),
            );
        }
        for text in [original, candidate] {
            if text.len() > PROOF_SOURCE_BYTES {
                return Err(format!(
                    "Lean translation supports at most {PROOF_SOURCE_BYTES} bytes per function"
                ));
            }
            if !text.bytes().all(|b| {
                b.is_ascii_alphanumeric()
                    || b" \t\r\n_$(){}:,;=&|^~>".contains(&b)
                    || ((boolean || guarded) && b"!?".contains(&b))
            }) {
                return Err("Lean translation requires plain ASCII syntax without comments, escapes or directives".into());
            }
        }
        if boolean {
            for function in [original_ir, candidate_ir] {
                render_bool(&function.result, 0)?;
            }
            check_boolean_cases(original_ir, candidate_ir)?;
            Ok((
                BOOL_VERSION,
                sha256(BOOLEAN.as_bytes()),
                sha256([TRANSLATION, BOOLEAN].concat().as_bytes()),
                BOOL_RULE,
            ))
        } else if guarded {
            let (a, yes, no) = guarded_parts(&original_ir.result)?;
            let (b, first, second) = guarded_parts(&candidate_ir.result)?;
            if a == b || yes != second || no != first {
                return Err(
                    "guarded swap requires opposite guards and exchanged numeric arms".into(),
                );
            }
            render_guarded(original_ir)?;
            if modeled {
                return Ok(primitive::identity("guarded-swap-v1"));
            }
            Ok((
                GUARDED_VERSION,
                sha256([MODEL, GUARDED].concat().as_bytes()),
                sha256([TRANSLATION, GUARDED].concat().as_bytes()),
                "guarded-swap-v1",
            ))
        } else {
            let rule = number_rule(&original_ir.result, &candidate_ir.result)
                .ok_or(if modeled {
                    "Lean over all modeled inputs supports bitwise rules and guard swaps. Use ordinary compare for other expressions or an explicit --domain for a narrower claim."
                } else {
                    "no approved Lean proof rule matches these bitwise expressions"
                })?;
            render(&original_ir.result, &(0..original_ir.arity), 0)?;
            render(&candidate_ir.result, &(0..candidate_ir.arity), 0)?;
            if modeled {
                return Ok(primitive::identity(rule));
            }
            Ok((
                MODEL_VERSION,
                sha256(MODEL.as_bytes()),
                sha256(TRANSLATION.as_bytes()),
                rule,
            ))
        }
    }

    /// Reparse embedded sources and compare every field against the current approved model.
    ///
    /// # Errors
    /// Rejects tampering, stale models, stale rules and sources not matching the stored IR.
    pub fn validate(&self) -> Result<(), String> {
        let expected = Self::build(
            &self.original.text,
            &self.candidate.text,
            [self.original.language, self.candidate.language],
            &self.domains,
        )?;
        if *self != expected {
            return Err("certificate binding mismatch: source, IR, assumptions, model, rule or toolchain changed".into());
        }
        Ok(())
    }
    /// Canonical artifact identity; provides integrity binding, not baseline approval or authorship.
    ///
    /// # Errors
    /// Returns serialization errors.
    pub fn identity(&self) -> Result<String, String> {
        serde_json::to_vec(self)
            .map(|bytes| sha256(&bytes))
            .map_err(|error| error.to_string())
    }
    /// Emit closed Lean source and IR obligations using decimal byte lists and fixed tactics.
    ///
    /// # Errors
    /// Rejects invalid certificates or IR outside the approved proof language.
    pub fn lean_obligation(&self) -> Result<String, String> {
        Self::assemble(std::slice::from_ref(self), false)
    }

    /// Check bindings and share definitions across distinct numbered theorem namespaces.
    ///
    /// # Errors
    /// Rejects invalid members and batches outside the count or source limits.
    pub fn lean_batch(certificates: &[Self]) -> Result<String, String> {
        Self::assemble(certificates, true)
    }

    /// Whether this certificate requests the pure boolean model.
    #[must_use]
    pub fn is_boolean(&self) -> bool {
        self.model == BOOL_VERSION
    }

    /// Whether this certificate covers every supported primitive at every position.
    #[must_use]
    pub fn is_modeled(&self) -> bool {
        self.model == primitive::MODEL_VERSION
    }

    /// Whether this model proves a signed integer output encoding.
    #[must_use]
    pub fn is_bitwise(&self) -> bool {
        self.model == MODEL_VERSION || (self.is_modeled() && !self.is_guarded())
    }

    /// Whether the proof selects numeric expressions with a boolean parameter.
    #[must_use]
    pub fn is_guarded(&self) -> bool {
        self.model == GUARDED_VERSION || (self.is_modeled() && self.rule == "guarded-swap-v1")
    }

    fn assemble(certificates: &[Self], numbered: bool) -> Result<String, String> {
        if !(1..=MAX_PROOF_BATCH).contains(&certificates.len()) {
            return Err(format!("expected 1 to {MAX_PROOF_BATCH} certificates"));
        }
        let mut proof = [MODEL, TRANSLATION].concat();
        if certificates.iter().any(Self::is_bitwise) {
            proof.push_str(OUTPUT);
        }
        if certificates.iter().any(Self::is_boolean) {
            proof.push_str(BOOLEAN);
        }
        let modeled = certificates.iter().any(Self::is_modeled);
        if modeled || certificates.iter().any(Self::is_guarded) {
            proof.push_str(GUARDED);
        }
        if modeled {
            proof.push_str(primitive::SOURCE);
        }
        for (index, certificate) in certificates.iter().enumerate() {
            certificate
                .validate()
                .map_err(|e| format!("certificate {index}: {e}"))?;
            let suffix = if numbered {
                index.to_string()
            } else {
                String::new()
            };
            certificate.append_lean(&mut proof, &suffix)?;
            if numbered && proof.len() > MAX_BATCH_BYTES {
                return Err("combined Lean obligation exceeds byte budget".into());
            }
        }
        Ok(proof)
    }

    fn append_lean(&self, proof: &mut String, suffix: &str) -> Result<(), String> {
        let arity = self.original_ir.arity;
        let (language, original, candidate) = if self.is_boolean() {
            (
                "Parity.Boolean",
                render_bool(&self.original_ir.result, 0)?,
                render_bool(&self.candidate_ir.result, 0)?,
            )
        } else if self.is_guarded() {
            (
                "Parity.Guarded",
                render_guarded(&self.original_ir)?,
                render_guarded(&self.candidate_ir)?,
            )
        } else {
            (
                "Parity.NumberModel Parity.Source",
                render(&self.original_ir.result, &(0..arity), 0)?,
                render(&self.candidate_ir.result, &(0..arity), 0)?,
            )
        };
        let bytes_type = if self.is_bitwise() {
            "Bytes"
        } else {
            "Parity.Source.Bytes"
        };
        let original_ts = self.original.language == Language::TypeScript;
        let candidate_ts = self.candidate.language == Language::TypeScript;
        let original_bytes = self.original.text.as_bytes();
        let candidate_bytes = self.candidate.text.as_bytes();
        let _ = write!(
            proof,
            r#"
namespace Parity.Certificate{suffix}
open {language}
set_option maxRecDepth 8192
def originalBytes : {bytes_type} := {original_bytes:?}
def candidateBytes : {bytes_type} := {candidate_bytes:?}
def original : Expr := {original}
def candidate : Expr := {candidate}

theorem originalTranslation : translate {original_ts} originalBytes = some ({arity}, original) := by
  first
  | rfl
  | have rejected : parse {original_ts} originalBytes = none := rfl
    fail "PARITY_UNSUPPORTED_ORIGINAL{suffix}"
theorem candidateTranslation : translate {candidate_ts} candidateBytes = some ({arity}, candidate) := by
  first
  | rfl
  | have rejected : parse {candidate_ts} candidateBytes = none := rfl
    fail "PARITY_UNSUPPORTED_CANDIDATE{suffix}"

"#
        );
        if self.is_modeled() {
            return self.append_primitive(proof, suffix, original_ts, candidate_ts);
        }
        if self.is_boolean() {
            append_boolean_proof(proof, suffix, original_ts, candidate_ts);
            return Ok(());
        }
        if self.is_guarded() {
            append_guarded_proof(proof, suffix, original_ts, candidate_ts);
            return Ok(());
        }
        let tactic = self.number_tactic()?;
        let _ = write!(
            proof,
            r"theorem checkedIR (inputs : Nat → BitVec 64) :
  evaluate (fun index => decode (inputs index)) original =
  evaluate (fun index => decode (inputs index)) candidate := by
  {tactic}

theorem checked (inputs : Nat → BitVec 64) :
    ∃ result, execute {original_ts} originalBytes (fun index => decode (inputs index)) = some result ∧
      execute {candidate_ts} candidateBytes (fun index => decode (inputs index)) = some result := by
  refine ⟨evaluate (fun index => decode (inputs index)) candidate, ?_, ?_⟩
  · rw [translation_correct _ _ _ _ originalTranslation, checkedIR inputs]
  · exact translation_correct _ _ _ _ candidateTranslation _

open Parity.Output

theorem checkedOutput (inputs : Nat → BitVec 64) :
    ∃ word : BitVec 32,
      execute {original_ts} originalBytes (fun index => decode (inputs index)) = some (ofInt32 word) ∧
      execute {candidate_ts} candidateBytes (fun index => decode (inputs index)) = some (ofInt32 word) ∧
      exactInt32 word (ofInt32 word) ∧
      (∀ bits, exactInt32 word (decode bits) ↔ bits = encode word) ∧
      toInt32 (decode (encode word)) = word := by
  obtain ⟨result, orig, cand⟩ := checked inputs
  have value := Option.some.inj (cand.symm.trans (translation_correct _ _ _ _ candidateTranslation _))
  subst result
  exact ⟨_, orig, cand, canonical _⟩

#print axioms originalTranslation
#print axioms candidateTranslation
#print axioms checkedIR
#print axioms checked
#print axioms checkedOutput
end Parity.Certificate{suffix}
"
        );
        Ok(())
    }

    fn number_tactic(&self) -> Result<String, String> {
        let lemma = match self.rule.as_str() {
            "bitwise-union-v1" => {
                let (left, right) =
                    union_operands(&self.original_ir.result).ok_or("invalid union")?;
                let left = render(left, &(0..self.original_ir.arity), 0)?;
                let right = render(right, &(0..self.original_ir.arity), 0)?;
                let theorem = if self.is_modeled() {
                    "bitwise_union"
                } else {
                    "bitwise_union_binary64"
                };
                return Ok(format!("exact {theorem} {left} {right} inputs"));
            }
            "bitwise-not-and-v1" => "not_and",
            "bitwise-not-or-v1" => "not_or",
            "bitwise-not-xor-v1" => "not_xor_left",
            "bitwise-factor-and-v1" => "and_or_distrib_left",
            _ => return Err("unknown proof rule".into()),
        };
        Ok(format!(
            "simp only [original, candidate, evaluate, toInt32_ofInt32, BitVec.{lemma}]"
        ))
    }
}
fn union_operands(expression: &Expr) -> Option<(&Expr, &Expr)> {
    let Expr::Binary(root, and, xor) = expression else {
        return None;
    };
    let Expr::Binary(and_op, left, right) = and.as_ref() else {
        return None;
    };
    let Expr::Binary(xor_op, xor_left, xor_right) = xor.as_ref() else {
        return None;
    };
    (*root == BinaryOp::BitOr
        && *and_op == BinaryOp::BitAnd
        && *xor_op == BinaryOp::BitXor
        && left == xor_left
        && right == xor_right)
        .then_some((left, right))
}
fn render(
    expression: &Expr,
    inputs: &std::ops::Range<usize>,
    depth: usize,
) -> Result<String, String> {
    if depth > 48 {
        return Err("Lean proof IR exceeds depth budget".into());
    }
    match expression {
        Expr::Input(index) if inputs.contains(index) => Ok(format!("(.input {index})")),
        Expr::Unary(operator, operand) if *operator == UnaryOp::BitNot => {
            Ok(format!("(.not {})", render(operand, inputs, depth + 1)?))
        }
        Expr::Binary(operator, left, right) if ["&", "|", "^"].contains(&operator.as_str()) => {
            let operator = match operator.as_str() {
                "&" => "and",
                "|" => "or",
                _ => "xor",
            };
            Ok(format!(
                "(.{operator} {} {})",
                render(left, inputs, depth + 1)?,
                render(right, inputs, depth + 1)?
            ))
        }
        _ => Err("Lean proof IR supports only in-range number inputs and &, |, ^, ~".into()),
    }
}

fn number_rule(original: &Expr, candidate: &Expr) -> Option<&'static str> {
    use BinaryOp::{BitAnd, BitOr, BitXor};
    use Expr::{Binary, Unary};
    use UnaryOp::BitNot;
    let Binary(op, x, y) = candidate else {
        return None;
    };
    if *op == BitOr && union_operands(original) == Some((x, y)) {
        return Some("bitwise-union-v1");
    }
    if let Unary(BitNot, inner) = original
        && let Binary(before, a, b) = inner.as_ref()
        && matches!(x.as_ref(), Unary(BitNot, lhs) if lhs == a)
    {
        if *before == BitXor && *op == BitXor && y == b {
            return Some("bitwise-not-xor-v1");
        }
        if matches!(y.as_ref(), Unary(BitNot, rhs) if rhs == b) {
            return match (before, op) {
                (BitAnd, BitOr) => Some("bitwise-not-and-v1"),
                (BitOr, BitAnd) => Some("bitwise-not-or-v1"),
                _ => None,
            };
        }
    }
    if let Binary(BitOr, left, right) = original
        && let Binary(BitAnd, a, b) = left.as_ref()
        && let Binary(BitAnd, c, d) = right.as_ref()
        && let Binary(BitOr, e, f) = y.as_ref()
        && *op == BitAnd
        && a == x
        && c == x
        && b == e
        && d == f
    {
        return Some("bitwise-factor-and-v1");
    }
    None
}

fn check_boolean_cases(a: &Function, b: &Function) -> Result<(), String> {
    for mask in 0..(1 << a.arity) {
        let mut inputs = [Value::Boolean(false); 4];
        for (i, input) in inputs[..a.arity].iter_mut().enumerate() {
            *input = Value::Boolean(mask & (1 << i) != 0);
        }
        if evaluate(a, &inputs[..a.arity])? != evaluate(b, &inputs[..a.arity])? {
            return Err("boolean proof rule does not apply to different truth tables; use compare without --proof for witnesses".into());
        }
    }
    Ok(())
}

fn render_bool(expr: &Expr, depth: usize) -> Result<String, String> {
    if depth > 48 {
        return Err("Lean proof IR exceeds depth budget".into());
    }
    let child = |x| render_bool(x, depth + 1);
    match expr {
        Expr::Input(i) => Ok(format!("(.input {i})")),
        Expr::Literal(Value::Boolean(b)) => Ok(format!("(.lit {b})")),
        Expr::Unary(UnaryOp::Not, x) => {
            Ok(format!("(.branch {} (.lit false) (.lit true))", child(x)?))
        }
        Expr::Binary(BinaryOp::And, a, b) => Ok(format!(
            "(.branch {} {} (.lit false))",
            child(a)?,
            child(b)?
        )),
        Expr::Binary(BinaryOp::Or, a, b) => {
            Ok(format!("(.branch {} (.lit true) {})", child(a)?, child(b)?))
        }
        Expr::Select(c, t, e) => Ok(format!(
            "(.branch {} {} {})",
            child(c)?,
            child(t)?,
            child(e)?
        )),
        _ => Err(
            "Lean boolean proof supports only boolean literals, inputs, !, &&, || and ?:".into(),
        ),
    }
}

fn append_boolean_proof(proof: &mut String, suffix: &str, original_ts: bool, candidate_ts: bool) {
    let _ = write!(
        proof,
        r"theorem checkedIR (inputs : Nat → Bool) :
    evaluate inputs original = evaluate inputs candidate := by
  dsimp only [original, candidate, evaluate] <;>
    cases h0 : inputs 0 <;> cases h1 : inputs 1 <;> cases h2 : inputs 2 <;> cases h3 : inputs 3 <;> rfl

theorem checked (inputs : Nat → Bool) :
    ∃ result, execute {original_ts} originalBytes inputs = some result ∧
      execute {candidate_ts} candidateBytes inputs = some result := by
  refine ⟨evaluate inputs candidate, ?_, ?_⟩
  · rw [translation_correct _ _ _ _ originalTranslation, checkedIR inputs]
  · exact translation_correct _ _ _ _ candidateTranslation _

#print axioms originalTranslation
#print axioms candidateTranslation
#print axioms checkedIR
#print axioms checked
end Parity.Certificate{suffix}
"
    );
}

fn guarded_parts(expression: &Expr) -> Result<(bool, &Expr, &Expr), String> {
    let Expr::Select(test, yes, no) = expression else {
        return Err("expected a boolean-guarded numeric conditional".into());
    };
    let negated = match test.as_ref() {
        Expr::Input(0) => false,
        Expr::Unary(UnaryOp::Not, flag) if **flag == Expr::Input(0) => true,
        _ => return Err("guard must be the first boolean parameter or its negation".into()),
    };
    Ok((negated, yes, no))
}

fn render_guarded(function: &Function) -> Result<String, String> {
    let (negated, yes, no) = guarded_parts(&function.result)?;
    let numbers = 1..function.arity;
    let yes = render(yes, &numbers, 1)?;
    let no = render(no, &numbers, 1)?;
    Ok(format!("⟨{negated}, {yes}, {no}⟩"))
}

fn append_guarded_proof(proof: &mut String, suffix: &str, original_ts: bool, candidate_ts: bool) {
    let _ = write!(
        proof,
        r"theorem checkedIR (flag : Bool) (inputs : Nat → BitVec 64) :
    evaluate flag (fun i => NumberModel.decode (inputs i)) original =
    evaluate flag (fun i => NumberModel.decode (inputs i)) candidate := by
  have arms : swap original = candidate := rfl
  rw [← arms]
  exact swap_correct original flag (fun i => NumberModel.decode (inputs i))

theorem checked (flag : Bool) (inputs : Nat → BitVec 64) :
    ∃ result, execute {original_ts} originalBytes flag (fun i => NumberModel.decode (inputs i)) = some result ∧
      execute {candidate_ts} candidateBytes flag (fun i => NumberModel.decode (inputs i)) = some result := by
  refine ⟨evaluate flag (fun i => NumberModel.decode (inputs i)) candidate, ?_, ?_⟩
  · rw [translation_correct _ _ _ _ originalTranslation, checkedIR flag inputs]
  · exact translation_correct _ _ _ _ candidateTranslation _ _

#print axioms originalTranslation
#print axioms candidateTranslation
#print axioms checkedIR
#print axioms checked
end Parity.Certificate{suffix}
"
    );
}
