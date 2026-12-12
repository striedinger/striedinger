use crate::{BinaryOp, Domain, ECMA262_REVISION, Expr, Function, Language, UnaryOp, lower};
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::fmt::Write;

const MODEL: &str = include_str!("../proofs/NumberBridge.lean");
const OUTPUT: &str = include_str!("../proofs/Output.lean");
const TRANSLATION: &str = include_str!("../proofs/Translation.lean");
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
    /// Approved proof rule; currently only the bitwise union identity.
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
    /// Construct a certificate for the approved identity over primitive number inputs.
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
            || domains.iter().any(|d| *d != Domain::Number)
        {
            return Err(
                "Lean certificates require matching arities and explicit primitive number domains"
                    .into(),
            );
        }
        for text in [original, candidate] {
            if text.len() > PROOF_SOURCE_BYTES {
                return Err(format!(
                    "Lean translation supports at most {PROOF_SOURCE_BYTES} bytes per function"
                ));
            }
            if !text
                .bytes()
                .all(|b| b.is_ascii_alphanumeric() || b" \t\r\n_$(){}:,;=&|^~>".contains(&b))
            {
                return Err("Lean translation requires plain ASCII bitwise syntax without comments, escapes or directives".into());
            }
        }
        let (left, right) = union_operands(&original_ir.result)
            .ok_or("no approved Lean proof rule matches the original IR")?;
        let expected = Expr::Binary(
            BinaryOp::BitOr,
            Box::new(left.clone()),
            Box::new(right.clone()),
        );
        if candidate_ir.result != expected {
            return Err("candidate IR does not match the approved bitwise union identity".into());
        }
        render(&original_ir.result, original_ir.arity, 0)?;
        render(&candidate_ir.result, candidate_ir.arity, 0)?;
        let original_hash = sha256(original.as_bytes());
        let candidate_hash = sha256(candidate.as_bytes());
        let binding = serde_json::to_vec(&(languages, &original_hash, &candidate_hash))
            .map_err(|error| error.to_string())?;
        Ok(Self {
            source_binding_sha256: sha256(&binding),
            format: FORMAT.into(),
            model: MODEL_VERSION.into(),
            model_sha256: sha256(MODEL.as_bytes()),
            translation_sha256: sha256(TRANSLATION.as_bytes()),
            specification_revision: ECMA262_REVISION.into(),
            rule: "bitwise-union-v1".into(),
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
        self.validate()?;
        let arity = self.original_ir.arity;
        let original = render(&self.original_ir.result, arity, 0)?;
        let candidate = render(&self.candidate_ir.result, arity, 0)?;
        let (left, right) =
            union_operands(&self.original_ir.result).ok_or("unsupported proof rule")?;
        let left = render(left, arity, 0)?;
        let right = render(right, arity, 0)?;
        let mut proof = MODEL.to_string();
        proof.push_str(TRANSLATION);
        proof.push_str(OUTPUT);
        let original_ts = self.original.language == Language::TypeScript;
        let candidate_ts = self.candidate.language == Language::TypeScript;
        let original_bytes = self.original.text.as_bytes();
        let candidate_bytes = self.candidate.text.as_bytes();
        let _ = write!(
            proof,
            r#"
namespace Parity.Certificate
open Parity.NumberModel Parity.Source
set_option maxRecDepth 8192
def originalBytes : Bytes := {original_bytes:?}
def candidateBytes : Bytes := {candidate_bytes:?}
def original : Expr := {original}
def candidate : Expr := {candidate}

theorem originalTranslation : translate {original_ts} originalBytes = some ({arity}, original) := by
  first
  | rfl
  | have rejected : parse {original_ts} originalBytes = none := rfl
    fail "PARITY_UNSUPPORTED_ORIGINAL"
theorem candidateTranslation : translate {candidate_ts} candidateBytes = some ({arity}, candidate) := by
  first
  | rfl
  | have rejected : parse {candidate_ts} candidateBytes = none := rfl
    fail "PARITY_UNSUPPORTED_CANDIDATE"

theorem checkedIR (inputs : Nat → BitVec 64) :
  evaluate (fun index => decode (inputs index)) original =
  evaluate (fun index => decode (inputs index)) candidate := by
  exact bitwise_union_binary64 {left} {right} inputs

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
end Parity.Certificate
"#
        );
        Ok(proof)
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
fn render(expression: &Expr, arity: usize, depth: usize) -> Result<String, String> {
    if depth > 48 {
        return Err("Lean proof IR exceeds depth budget".into());
    }
    match expression {
        Expr::Input(index) if *index < arity => Ok(format!("(.input {index})")),
        Expr::Unary(operator, operand) if *operator == UnaryOp::BitNot => {
            Ok(format!("(.not {})", render(operand, arity, depth + 1)?))
        }
        Expr::Binary(operator, left, right) if ["&", "|", "^"].contains(&operator.as_str()) => {
            let operator = match operator.as_str() {
                "&" => "and",
                "|" => "or",
                _ => "xor",
            };
            Ok(format!(
                "(.{operator} {} {})",
                render(left, arity, depth + 1)?,
                render(right, arity, depth + 1)?
            ))
        }
        _ => Err("Lean proof IR supports only in-range number inputs and &, |, ^, ~".into()),
    }
}
