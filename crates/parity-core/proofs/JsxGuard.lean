namespace Parity.Guard

inductive Outcome (Value State Trace Error : Type) where
  | normal (value : Value) (state : State) (trace : Trace)
  | abrupt (error : Error) (state : State) (trace : Trace)
  | diverges (trace : Trace)

variable {V W S T E : Type}

def continueWith (f : V → W) : Outcome V S T E → Outcome W S T E
  | .normal value state trace => .normal (f value) state trace
  | .abrupt error state trace => .abrupt error state trace
  | .diverges trace => .diverges trace

def logicalNot (truth : V → Bool) (evaluation : Outcome V S T E) :=
  continueWith (fun value => !(truth value)) evaluation

theorem doubleNegation (truth : V → Bool) (evaluation : Outcome V S T E) :
    continueWith truth evaluation =
    continueWith id (logicalNot id (logicalNot truth evaluation)) := by
  cases evaluation with
  | normal value state trace =>
    change Outcome.normal (truth value) state trace =
      Outcome.normal (!(!(truth value))) state trace
    cases truth value <;> rfl
  | abrupt => rfl
  | diverges => rfl

#print axioms doubleNegation

end Parity.Guard
