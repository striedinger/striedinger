namespace Parity.BatchEffects

inductive Event where
  | guardExit
  | progress
  | getPage
  | cleanup
  | aborted
  deriving DecidableEq

open Event

structure Setup where
  ready : Bool
  enabled : Bool
  cached : Bool
  immediate : Bool
  reports : Bool

def active (s : Setup) : Bool := s.ready && s.enabled && !s.cached

def observe (deferred : Bool) (s : Setup) : List Event :=
  if active s then
    if deferred && s.immediate then [cleanup, aborted]
    else if s.reports then [progress, getPage, cleanup] else [getPage, cleanup]
  else [guardExit]

def trace (deferred : Bool) : List Setup → List (List Event)
  | [] => []
  | s :: rest => observe deferred s :: trace deferred rest

def safe : List Setup → Prop
  | [] => True
  | s :: rest => (active s = true → s.immediate = false) ∧ safe rest

theorem single (s : Setup) :
    observe false s = observe true s ↔ (active s = true → s.immediate = false) := by
  unfold observe
  cases active s <;> cases s.immediate <;> cases s.reports <;> decide

theorem schedules (xs : List Setup) :
    trace false xs = trace true xs ↔ safe xs := by
  induction xs with
  | nil => exact ⟨fun _ => trivial, fun _ => rfl⟩
  | cons s rest ih =>
    constructor
    · intro eq
      have both := List.cons.inj eq
      exact ⟨(single s).mp both.1, ih.mp both.2⟩
    · intro h
      have head := (single s).mpr h.1
      have tail := ih.mpr h.2
      change observe false s :: trace false rest = observe true s :: trace true rest
      rw [head, tail]

#print axioms schedules

end Parity.BatchEffects
