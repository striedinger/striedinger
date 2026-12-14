namespace Parity.LinkedExec

inductive Completion where
  | normal
  | otherThrow
  | token (unicode : Bool)

def finish (body cleanup : Completion) : Completion :=
  match cleanup with
  | .normal => body
  | .otherThrow => .otherThrow
  | .token bit => .token bit

theorem normalFinally (body : Completion) : finish body .normal = body := rfl

theorem replaced (bit : Bool) : finish (.token bit) .otherThrow ≠ .token bit := by
  intro eq
  cases eq

structure Observation where
  reads : Nat
  escaped : Completion
  accepted : Bool

def observes (o : Observation) (bit : Bool) : Prop :=
  o.reads = 1 ∧ o.escaped = .token bit ∧ o.accepted = true

def confirms (pair : Bool → Observation) (bit : Bool) : Prop :=
  observes (pair false) bit ∧ observes (pair true) (!bit)

theorem separates (pair : Bool → Observation) (bit : Bool) (h : confirms pair bit) :
    (pair false).escaped ≠ (pair true).escaped := by
  intro eq
  have same := Completion.token.inj (h.1.2.1.symm.trans (eq.trans h.2.2.1))
  cases bit <;> cases same

theorem crossed (runs : Bool → Bool → Bool → Observation) (bit : Bool)
    (confirmed : ∀ graph audit, confirms (runs graph audit) bit) :
    (∀ graph audit, (runs graph audit false).escaped ≠ (runs graph audit true).escaped) ∧
    (∀ graph audit root, (runs graph audit root).escaped = (runs false false root).escaped) := by
  constructor
  · exact fun g a => separates _ _ (confirmed g a)
  · intro g a root
    cases root
    · exact (confirmed g a).1.2.1.trans (confirmed false false).1.2.1.symm
    · exact (confirmed g a).2.2.1.trans (confirmed false false).2.2.1.symm

theorem caught (o : Observation) (bit : Bool) (h : o.escaped = .normal) :
    ¬ observes o bit := by
  intro observed
  cases h.symm.trans observed.2.1

#print axioms normalFinally
#print axioms replaced
#print axioms separates
#print axioms crossed
#print axioms caught
end Parity.LinkedExec
