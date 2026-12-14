namespace Parity.StaticRender

inductive Result where
  | blocked
  | html (bytes : List Nat)

def atOffset : List Nat → Nat → Option Nat
  | [], _ => none
  | b :: _, 0 => some b
  | _ :: rest, n+1 => atOffset rest n

def observation (index : Nat) : Result → Option (Option Nat)
  | .blocked => none
  | .html bytes => some (atOffset bytes index)

def repeated (a b : Result) : Prop :=
  ∃ bytes, a = .html bytes ∧ b = .html bytes

theorem blockedLeft (r : Result) : ¬ repeated .blocked r := by
  intro h
  obtain ⟨_, eq, _⟩ := h
  cases eq

theorem stable (a b : Result) (h : repeated a b) : a = b := by
  obtain ⟨_, x, y⟩ := h
  exact x.trans y.symm

theorem distinguished (a b backA backB : Result) (index : Nat)
    (x : repeated a backA) (y : repeated b backB)
    (different : observation index a ≠ observation index b) :
    a ≠ b ∧ backB ≠ backA := by
  have first : a ≠ b := fun same => different (congrArg (observation index) same)
  exact ⟨first, fun same => first ((stable a backA x).trans
    (same.symm.trans (stable b backB y).symm))⟩

theorem shorter (l r : List Nat) (i : Nat) (b : Nat)
    (h : atOffset l i = none) (k : atOffset r i = some b) :
    observation i (.html l) ≠ observation i (.html r) := by
  intro eq
  have mismatch : none = some b := h.symm.trans ((Option.some.inj eq).trans k)
  cases mismatch

#print axioms blockedLeft
#print axioms stable
#print axioms distinguished
#print axioms shorter
end Parity.StaticRender
