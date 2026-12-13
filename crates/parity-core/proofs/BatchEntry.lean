namespace Parity.BatchEntry

inductive Event where
  | call
  | returned
  | abort
  | observerRejection
  | abortRejection

open Event

inductive Phase where
  | resume
  | caller
  | silent

structure State where
  aborted : Bool := false
  rejection : Option Event := none
  events : List Event := []

def step (guard : Bool) (s : State) : Phase → State
  | .silent => s
  | .caller =>
    { s with aborted := guard
             events := s.events ++ if guard then [returned, abort] else [returned] }
  | .resume =>
    if guard && s.aborted then { s with rejection := some abortRejection }
    else { s with rejection := some observerRejection, events := s.events ++ [call] }

def run (guard : Bool) (s : State) : List Phase → List Event
  | [] => s.events ++ s.rejection.toList
  | phase :: rest => run guard (step guard s phase) rest

def deferred : Nat → List Phase
  | 0 => [.resume]
  | n+1 => .silent :: deferred n

theorem stutter (guard : Bool) (s : State) (n : Nat) :
    run guard s (deferred n) = run guard s [.resume] := by
  induction n with
  | zero => rfl
  | succ n ih => exact ih

def forecast (guard : Bool) : List Event × List Event :=
  if guard then
    ([call, returned, abort, observerRejection], [returned, abort, abortRejection])
  else
    ([call, returned, observerRejection], [returned, call, observerRejection])

theorem traces (guard : Bool) (delay : Nat) :
    let original := run guard {} [.resume, .caller]
    let candidate := run guard {} (.caller :: deferred delay)
    (original, candidate) = forecast guard ∧ original ≠ candidate := by
  change (_, run guard (step guard {} .caller) (deferred delay)) = _ ∧
    _ ≠ run guard (step guard {} .caller) (deferred delay)
  rw [stutter]
  cases guard <;> exact ⟨rfl, fun h => by cases h⟩

#print axioms traces

end Parity.BatchEntry
