namespace Parity.LinkedRender

inductive Outcome where
  | blocked
  | html (bytes : List Nat)

structure Runs where
  forwardLeft : Outcome
  forwardRight : Outcome
  auditedRight : Outcome
  auditedLeft : Outcome

def confirms (r : Runs) (a b : List Nat) : Prop :=
  r.forwardLeft = .html a ∧ r.forwardRight = .html b ∧
  r.auditedRight = .html b ∧ r.auditedLeft = .html a

def distinguishes (r : Runs) : Prop :=
  r.forwardLeft ≠ r.forwardRight ∧ r.auditedRight ≠ r.auditedLeft

theorem sameProviders (r : Runs) (a b : List Nat)
    (successful : confirms r a b) (difference : a ≠ b) :
    distinguishes r := by
  obtain ⟨l, h, h', l'⟩ := successful
  constructor
  · intro eq
    exact difference (Outcome.html.inj (l.symm.trans (eq.trans h)))
  · intro eq
    exact difference (Outcome.html.inj (l'.symm.trans (eq.symm.trans h')))

theorem crossed (x y : Runs) (a b : List Nat)
    (first : confirms x a b) (second : confirms y a b)
    (difference : a ≠ b) :
    distinguishes x ∧ distinguishes y ∧
    x.forwardLeft = y.forwardLeft ∧ x.forwardRight = y.forwardRight := by
  exact ⟨sameProviders x a b first difference, sameProviders y a b second difference,
         first.1.trans second.1.symm, first.2.1.trans second.2.1.symm⟩

theorem providerOnly (r : Runs) (a b : List Nat)
    (h : r.forwardLeft = r.forwardRight) (different : a ≠ b) :
    ¬ confirms r a b := by
  intro observed
  exact (sameProviders r a b observed different).1 h

theorem failedAudit (r : Runs) (a b : List Nat) (h : r.auditedRight = .blocked) :
    ¬ confirms r a b := by
  intro observed
  cases h.symm.trans observed.2.2.1

#print axioms sameProviders
#print axioms crossed
#print axioms providerOnly
#print axioms failedAudit

def byteAt : List Nat → Nat → Option Nat
  | [], _ => none
  | x :: _, 0 => some x
  | _ :: xs, i + 1 => byteAt xs i

theorem prefixByte (a : List Nat) (i j : Nat) (earlier : j < i) :
    byteAt (a.take i) j = byteAt a j := by
  induction a generalizing i j with
  | nil => rw [List.take_nil]
  | cons x xs ih =>
    cases i with
    | zero => exact False.elim (Nat.not_lt_zero j earlier)
    | succ n =>
      cases j with
      | zero => rfl
      | succ k => exact ih n k (Nat.lt_of_succ_lt_succ earlier)

def firstDifference (a b : List Nat) (index : Nat) : Prop :=
  a.take index = b.take index ∧ byteAt a index ≠ byteAt b index

theorem earlierBytes (a b : List Nat) (i j : Nat) (atByte : firstDifference a b i)
    (earlier : j < i) : byteAt a j = byteAt b j := by
  exact (prefixByte a i j earlier).symm.trans
    ((congrArg (fun bytes => byteAt bytes j) atByte.1).trans (prefixByte b i j earlier))

theorem uniqueOffset (a b : List Nat) (i j : Nat)
    (first : firstDifference a b i) (second : firstDifference a b j) : i = j := by
  cases Nat.lt_trichotomy i j with
  | inl h => exact False.elim (first.2 (earlierBytes a b j i second h))
  | inr h =>
    cases h with
    | inl same => exact same
    | inr h => exact False.elim (second.2 (earlierBytes a b i j first h))

theorem crossedAt (x y : Runs) (a b : List Nat) (index : Nat)
    (first : confirms x a b) (second : confirms y a b) (atByte : firstDifference a b index) :
    distinguishes x ∧ distinguishes y ∧
    x.forwardLeft = y.forwardLeft ∧ x.forwardRight = y.forwardRight := by
  apply crossed x y a b first second
  intro eq
  exact atByte.2 (congrArg (fun bytes => byteAt bytes index) eq)

#print axioms prefixByte
#print axioms earlierBytes
#print axioms uniqueOffset
#print axioms crossedAt
end Parity.LinkedRender
