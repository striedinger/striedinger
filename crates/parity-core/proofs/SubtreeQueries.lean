namespace Parity.SubtreeQueries

abbrev Hosts := List (Option Nat)
abbrev Sample := Hosts × Hosts

def count (r : Nat) : Hosts → Nat
  | [] => 0
  | x :: xs => if x = some r then (count r xs).succ else count r xs

def selected (r : Nat) : Hosts → Hosts
  | [] => []
  | x :: xs => if x = some r then x :: selected r xs else selected r xs

theorem countMatches (r : Nat) (hosts : Hosts) : count r hosts = (selected r hosts).length := by
  induction hosts with
  | nil => rfl
  | cons x xs ih =>
    rw [count, selected]
    split
    · exact congrArg Nat.succ ih
    · exact ih

def every (p : α → Bool) : List α → Bool
  | [] => true
  | x :: xs => if p x then every p xs else false

theorem everySpec (p : α → Bool) (xs : List α) (P : α → Prop)
    (test : ∀ x, p x = true ↔ P x) :
    every p xs = true ↔ ∀ x ∈ xs, P x := by
  induction xs with
  | nil =>
    constructor
    · intro _ x h
      cases h
    · intro _
      rfl
  | cons x xs ih =>
    rw [every]
    constructor
    · intro h y hy
      split at h
      · next checked =>
        cases hy with
        | head => exact (test x).mp checked
        | tail _ t => exact ih.mp h y t
      · contradiction
    · intro h
      rw [ite_eq_left ((test x).mpr (h x (.head _)))]
      exact ih.mpr fun y hy => h y (.tail x hy)

def agrees (roles : List Nat) (s : Sample) : Bool :=
  every (fun r => decide (count r s.1 = count r s.2)) roles

def EqualCounts (roles : List Nat) (s : Sample) : Prop :=
  ∀ r ∈ roles, (selected r s.1).length = (selected r s.2).length

theorem agreesSpec (roles : List Nat) (s : Sample) :
    agrees roles s = true ↔ EqualCounts roles s := by
  unfold agrees EqualCounts
  apply everySpec
  intro r
  rw [countMatches, countMatches]
  exact ⟨of_decide_eq_true, decide_eq_true⟩

def uniform (roles : List Nat) (samples : List Sample) (expected : Bool) : Bool :=
  every (fun s => decide (agrees roles s = expected)) samples

theorem sound (roles : List Nat) (samples : List Sample) :
    (uniform roles samples true = true ↔ ∀ s ∈ samples, EqualCounts roles s) ∧
    (uniform roles samples false = true ↔ ∀ s ∈ samples, ¬ EqualCounts roles s) := by
  constructor
  · unfold uniform
    apply everySpec
    intro s
    exact ⟨fun h => (agreesSpec roles s).mp (of_decide_eq_true h),
      fun h => decide_eq_true ((agreesSpec roles s).mpr h)⟩
  · unfold uniform
    apply everySpec
    intro s
    constructor
    · intro h same
      have bad := of_decide_eq_true h
      rw [(agreesSpec roles s).mpr same] at bad
      contradiction
    · intro h
      apply decide_eq_true
      cases eq : agrees roles s with
      | false => rfl
      | true => exact False.elim (h ((agreesSpec roles s).mp eq))

#print axioms sound

end Parity.SubtreeQueries
