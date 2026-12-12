use super::{Certificate, GUARDED, MODEL, TRANSLATION, sha256};
use std::fmt::Write;

pub(super) const MODEL_VERSION: &str = "primitive-inputs-v1";
pub(super) const SOURCE: &str = include_str!("../../proofs/Primitive.lean");

pub(super) fn identity(rule: &'static str) -> (&'static str, String, String, &'static str) {
    (
        MODEL_VERSION,
        sha256([MODEL, GUARDED, SOURCE].concat().as_bytes()),
        sha256([TRANSLATION, GUARDED, SOURCE].concat().as_bytes()),
        rule,
    )
}

impl Certificate {
    pub(super) fn append_primitive(
        &self,
        proof: &mut String,
        suffix: &str,
        original_ts: bool,
        candidate_ts: bool,
    ) -> Result<(), String> {
        if self.is_guarded() {
            let _ = write!(
                proof,
                r"theorem checkedIR (inputs : Nat → Primitive.Value) :
    Primitive.select inputs original = Primitive.select inputs candidate := by
  have arms : swap original = candidate := rfl
  rw [← arms]
  exact Primitive.swap_correct original inputs

theorem checkedModeled (inputs : Nat → Primitive.Value) :
    ∃ result, Primitive.executeGuarded {original_ts} originalBytes inputs = some result ∧
      Primitive.executeGuarded {candidate_ts} candidateBytes inputs = some result := by
  refine ⟨Primitive.select inputs candidate, ?_, ?_⟩
  · rw [Primitive.guarded_correct _ _ _ _ originalTranslation, checkedIR inputs]
  · exact Primitive.guarded_correct _ _ _ _ candidateTranslation _
"
            );
        } else {
            let tactic = self.number_tactic()?;
            let _ = write!(
                proof,
                r"theorem checkedIR (inputs : Nat → Number) :
    evaluate inputs original = evaluate inputs candidate := by
  {tactic}

open Parity.Output

theorem checkedModeled (inputs : Nat → Primitive.Value) :
    ∃ word : BitVec 32,
      Primitive.execute {original_ts} originalBytes inputs = some (.number (ofInt32 word)) ∧
      Primitive.execute {candidate_ts} candidateBytes inputs = some (.number (ofInt32 word)) ∧
      exactInt32 word (ofInt32 word) ∧
      (∀ bits, exactInt32 word (decode bits) ↔ bits = encode word) ∧
      toInt32 (decode (encode word)) = word := by
  have h : Primitive.evaluate inputs original = Primitive.evaluate inputs candidate :=
    congrArg Primitive.Value.number (checkedIR (fun i => Primitive.numeric (inputs i)))
  rw [Primitive.translation_correct _ _ _ _ originalTranslation,
      Primitive.translation_correct _ _ _ _ candidateTranslation, h]
  exact ⟨_, rfl, rfl, canonical _⟩
"
            );
        }
        let _ = write!(
            proof,
            r"
#print axioms originalTranslation
#print axioms candidateTranslation
#print axioms checkedIR
#print axioms checkedModeled
end Parity.Certificate{suffix}
"
        );
        Ok(())
    }
}
