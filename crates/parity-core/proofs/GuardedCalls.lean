namespace Parity.GuardedCalls

inductive Primitive where
  | string | number | bigint | boolean | symbol
  deriving DecidableEq

inductive Value (V : Type) where
  | primitive (kind : Primitive) (data : V)
  | other (data : V)

variable {V S Result : Type}

def matchesKind (kind : Primitive) : Value V → Prop
  | .primitive tag _ => tag = kind
  | .other _ => False

instance (k : Primitive) (v : Value V) : Decidable (matchesKind k v) := by
  cases v <;> unfold matchesKind <;> infer_instance

inductive Route (V S Result : Type) where
  | literal (value : V) (state : S)
  | guard (value : Value V) (state : S) (miss : Result)
  | stop (result : Result)
  | forward (previous : Route V S Result) (step : S → Result ⊕ S)

def run (k : Primitive) (resume : Value V → S → Result) : Route V S Result → Result
  | .literal v s => resume (.primitive k v) s
  | .guard v s miss => if matchesKind k v then resume v s else miss
  | .stop result => result
  | .forward previous step =>
    run k (fun v s => match step s with
      | .inl result => result
      | .inr next => resume v next) previous

theorem restrict (k : Primitive) (r : Route V S Result)
    (a b : Value V → S → Result)
    (agree : ∀ v s, matchesKind k v → a v s = b v s) :
    run k a r = run k b r := by
  induction r generalizing a b with
  | literal v s => exact agree _ _ (Eq.refl k)
  | guard v s miss =>
    simp only [run]
    split
    · exact agree _ _ (by assumption)
    · rfl
  | stop => rfl
  | forward previous step ih =>
    rw [run, run]
    apply ih
    intro v s known
    cases step s with
    | inl => rfl
    | inr next => exact agree v next known

theorem sameBranch (k : Primitive) (r : Route V S Result)
    (chosen fallback : Value V → S → Result) :
    run k (fun v s => if matchesKind k v then chosen v s else fallback v s) r =
      run k chosen r := by
  apply restrict
  intro v s known
  exact ite_eq_left known

#print axioms restrict
#print axioms sameBranch

end Parity.GuardedCalls
