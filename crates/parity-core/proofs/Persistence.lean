namespace Parity.Persistence

inductive Event (A : Type) where
  | choose (value : A)
  | acknowledge
  | fail

structure State (A S : Type) where
  direct : S
  deferred : S
  pending : List A

variable {A S : Type} (commit : S → A → S)

def start (s : S) : State A S := ⟨s, s, []⟩

def step (s : State A S) : Event A → State A S
  | .choose a => ⟨commit s.direct a, s.deferred, s.pending ++ [a]⟩
  | .acknowledge =>
    match s.pending with
    | [] => s
    | a :: rest => ⟨s.direct, commit s.deferred a, rest⟩
  | .fail => ⟨s.direct, s.deferred, s.pending.tail⟩

def successful : List (Event A) → Prop
  | [] => True
  | .choose _ :: rest | .acknowledge :: rest => successful rest
  | .fail :: _ => False

def agrees (s : State A S) : Prop :=
  s.pending.foldl commit s.deferred = s.direct

theorem appendStep (pending : List A) (s : S) (a : A) :
    (pending ++ [a]).foldl commit s = commit (pending.foldl commit s) a := by
  induction pending generalizing s with
  | nil => rfl
  | cons x xs ih => exact ih (commit s x)

theorem invariant (xs : List (Event A)) (ok : successful xs) (s : State A S)
    (h : agrees commit s) : agrees commit (xs.foldl (step commit) s) := by
  induction xs generalizing s with
  | nil => exact h
  | cons e rest ih =>
    cases e with
    | fail => exact False.elim ok
    | choose a =>
      apply ih ok
      unfold agrees
      change (s.pending ++ [a]).foldl commit s.deferred = commit s.direct a
      exact (appendStep commit s.pending s.deferred a).trans (congrArg (fun q => commit q a) h)
    | acknowledge =>
      apply ih ok
      cases s with
      | mk d w ps => cases ps <;> exact h

theorem drained (xs : List (Event A)) (ok : successful xs) (s : S)
    (empty : (xs.foldl (step commit) (start s)).pending = []) :
    (xs.foldl (step commit) (start s)).deferred =
    (xs.foldl (step commit) (start s)).direct := by
  have h := invariant commit xs ok (start s) rfl
  unfold agrees at h
  rw [empty] at h
  exact h

theorem immediate (s : S) (a : A) (changed : commit s a ≠ s) :
    let state := step commit (start s) (.choose a)
    state.direct ≠ state.deferred := changed

theorem failure (s : S) (a : A) (changed : commit s a ≠ s) :
    let state := step commit (step commit (start s) (.choose a)) .fail
    state.direct ≠ state.deferred := changed

#print axioms invariant
#print axioms drained
#print axioms immediate
#print axioms failure

end Parity.Persistence
