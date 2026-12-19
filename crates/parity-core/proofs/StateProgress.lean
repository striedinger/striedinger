import Std

namespace ParityState

variable {State Event : Type}

def walk (step : State → Event → State) (start : State) (stream : Nat → Event) : Nat → State
  | 0 => start
  | n + 1 => step (walk step start stream n) (stream n)

theorem progress (step : State → Event → State) (goal : State → Bool)
    (rank : State → Nat)
    (decreases : ∀ s e, 0 < rank s → goal s = false →
      0 < rank (step s e) ∧ rank (step s e) < rank s)
    (start : State) (active : 0 < rank start) (stream : Nat → Event) :
    ∃ n, goal (walk step start stream n) = true := by
  let path := walk step start stream
  suffices h : ∀ k i : Nat, 0 < rank (path i) → rank (path i) < k →
      ∃ n, goal (path n) = true from
    h (rank start + 1) 0 active (Nat.lt_succ_self _)
  intro k
  induction k with
  | zero =>
    intro i _ impossible
    exact False.elim (Nat.not_lt_zero _ impossible)
  | succ k ih =>
    intro i positive bound
    cases reached : goal (path i) with
    | true => exact ⟨i, reached⟩
    | false =>
      have dec := decreases _ (stream i) positive reached
      exact ih (i + 1) dec.left (Nat.lt_of_lt_of_le dec.right (Nat.le_of_lt_succ bound))

end ParityState
