namespace Parity.StrictSwap

inductive Outcome (V S T E : Type) where
  | normal (value : V) (state : S) (trace : T)
  | abrupt (error : E) (state : S) (trace : T)
  | diverges (trace : T)

variable {V S T E : Type}

def bind (evaluation : Outcome V S T E)
    (next : V → S → T → Outcome V S T E) : Outcome V S T E :=
  match evaluation with
  | .normal value state trace => next value state trace
  | .abrupt error state trace => .abrupt error state trace
  | .diverges trace => .diverges trace

def choose (left : Outcome V S T E)
    (right : S → T → Outcome V S T E) (test : V → V → Bool)
    (yes no : S → T → Outcome V S T E) :=
  bind left fun a state trace =>
    bind (right state trace) fun b state' trace' =>
      if test a b then yes state' trace' else no state' trace'

theorem exchange (left : Outcome V S T E)
    (right : S → T → Outcome V S T E) (equal : V → V → Bool)
    (yes no : S → T → Outcome V S T E) :
    choose left right equal yes no =
    choose left right (fun a b => !(equal a b)) no yes := by
  cases left with
  | normal a state trace =>
    unfold choose
    simp only [bind]
    cases right state trace with
    | normal b s t =>
      change (if equal a b then yes s t else no s t) = (if !(equal a b) then no s t else yes s t)
      cases equal a b <;> rfl
    | abrupt => rfl
    | diverges => rfl
  | abrupt => rfl
  | diverges => rfl

#print axioms exchange

end Parity.StrictSwap
