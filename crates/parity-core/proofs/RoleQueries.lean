namespace Parity.RoleQueries

abbrev Role := Option Nat

structure Choices where
  first : Role
  second : Role

def pick (c : Choices) (alternate : Bool) : Role :=
  if alternate then c.second else c.first

def agree (a b : Role) : Prop :=
  ∀ role : Nat, a = some role ↔ b = some role

theorem exactObservation (a b : Role) : agree a b ↔ a = b := by
  constructor
  · intro h
    cases a with
    | some r => exact ((h r).mp rfl).symm
    | none =>
      cases b with
      | none => rfl
      | some r => exact (h r).mpr rfl
  · intro h
    rw [h]
    exact fun _ => Iff.rfl

inductive Result where
  | same
  | different
  | undetermined

def classify (x y : Choices) : Result :=
  if x.first = y.first ∧ x.first = y.second ∧ x.second = y.first ∧ x.second = y.second then .same
  else if x.first ≠ y.first ∧ x.first ≠ y.second ∧ x.second ≠ y.first ∧ x.second ≠ y.second then .different
  else .undetermined

def allAgree (x y : Choices) : Prop := ∀ i j, agree (pick x i) (pick y j)
def allDiffer (x y : Choices) : Prop := ∀ i j, ¬ agree (pick x i) (pick y j)

def Valid (x y : Choices) : Result → Prop
    | .same => allAgree x y
    | .different => allDiffer x y
    | .undetermined => ¬ allAgree x y ∧ ¬ allDiffer x y

theorem sound (x y : Choices) : Valid x y (classify x y) := by
  unfold classify
  split
  · next h =>
    intro i j
    apply (exactObservation _ _).mpr
    cases i <;> cases j
    · exact h.1
    · exact h.2.1
    · exact h.2.2.1
    · exact h.2.2.2
  · next noEqual =>
    split
    · next h =>
      intro i j eq
      have same := (exactObservation _ _).mp eq
      cases i <;> cases j
      · exact h.1 same
      · exact h.2.1 same
      · exact h.2.2.1 same
      · exact h.2.2.2 same
    · next noDifferent =>
      constructor
      · intro h
        have eq := fun i j => (exactObservation _ _).mp (h i j)
        exact noEqual ⟨eq false false, eq false true, eq true false, eq true true⟩
      · intro h
        have ne := fun i j (eq : pick x i = pick y j) => h i j ((exactObservation _ _).mpr eq)
        exact noDifferent ⟨ne false false, ne false true, ne true false, ne true true⟩

#print axioms sound

end Parity.RoleQueries
