namespace Parity.ListQueries

structure Pattern where
  fixed : Nat
  perVisit : Nat

structure Query where
  left : Pattern
  right : Pattern

def Pattern.render (p : Pattern) : Nat → Nat
  | 0 => p.fixed
  | n + 1 => p.render n + p.perVisit

def Pattern.total (p : Pattern) (n : Nat) := p.fixed + n * p.perVisit

theorem closedForm (p : Pattern) (n : Nat) : p.render n = p.total n := by
  unfold Pattern.total
  induction n with
  | zero => rw [Pattern.render, Nat.zero_mul, Nat.add_zero]
  | succ n ih => rw [Pattern.render, ih, Nat.succ_mul, Nat.add_assoc]

def identical (qs : List Query) : Prop :=
  ∀ q ∈ qs, q.left.fixed = q.right.fixed ∧ q.left.perVisit = q.right.perVisit

def accepts (qs : List Query) (bound n : Nat) : Prop :=
  identical qs ∨ (n ≤ bound ∧ ∀ q ∈ qs, q.left.total n = q.right.total n)

theorem cancelLE {x y k : Nat} (h : x + k ≤ y + k) : x ≤ y := by
  induction k with
  | zero => exact h
  | succ _ ih => exact ih (Nat.le_of_succ_le_succ h)

theorem cancelEq {x y k : Nat} (h : x + k = y + k) : x = y := by
  induction k with
  | zero => exact h
  | succ _ ih => exact ih (Nat.succ.inj h)

theorem crossing (x y : Pattern) (n : Nat) (lt : x.perVisit < y.perVisit)
    (eq : x.total n = y.total n) : n ≤ x.fixed := by
  have h := Nat.mul_le_mul_left n (show x.perVisit.succ ≤ y.perVisit from lt)
  rw [Nat.mul_succ, Nat.add_comm] at h
  have step := Nat.le_trans h (Nat.le_add_left (n * y.perVisit) y.fixed)
  unfold Pattern.total at eq
  rw [← eq] at step
  exact cancelLE step

theorem sound (qs : List Query) (bound n : Nat)
    (limits : ∀ q ∈ qs, q.left.fixed ≤ bound ∧ q.right.fixed ≤ bound) :
    accepts qs bound n ↔ ∀ q ∈ qs, q.left.render n = q.right.render n := by
  constructor
  · intro accepted q h
    rw [closedForm, closedForm]
    cases accepted with
    | inl same =>
      have pair := same q h
      unfold Pattern.total
      rw [pair.1, pair.2]
    | inr hit => exact hit.2 q h
  · intro agree
    have total : ∀ q ∈ qs, q.left.total n = q.right.total n := by
      intro q h
      rw [← closedForm, ← closedForm]
      exact agree q h
    cases Nat.lt_or_ge bound n with
    | inr small => exact Or.inr ⟨small, total⟩
    | inl large =>
      left
      intro q h
      have eq := total q h
      have max := limits q h
      have same : q.left.perVisit = q.right.perVisit := by
        rcases Nat.lt_trichotomy q.left.perVisit q.right.perVisit with lt | eqv | gt
        · exact False.elim (Nat.not_le_of_lt large
            (Nat.le_trans (crossing _ _ n lt eq) max.1))
        · exact eqv
        · exact False.elim (Nat.not_le_of_lt large
            (Nat.le_trans (crossing _ _ n gt eq.symm) max.2))
      unfold Pattern.total at eq
      rw [same] at eq
      exact ⟨cancelEq eq, same⟩

#print axioms sound

end Parity.ListQueries
