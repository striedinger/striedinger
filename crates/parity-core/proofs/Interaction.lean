namespace Parity.Interaction

inductive Seed where
  | direct
  | localRead (decl ref : Nat)

inductive Argument where
  | undefined
  | uninitialized
  | differentSlot
  deriving DecidableEq

def read (ready : Bool) : Seed → Argument
  | .direct => .undefined
  | .localRead decl ref =>
    if decl == ref then
      if ready then .undefined else .uninitialized
    else .differentSlot

structure Site where
  fragments : List String
  seed : Seed
  fieldset : Bool
  suffix : Nat
  direct : Nat
  mapped : Nat

structure Continuation where
  fragments : List String
  argument : Argument
  directOffset : Nat
  mappedOffset : Nat

def project (s : Site) : Continuation :=
  ⟨s.fragments, read true s.seed, s.direct - s.suffix, s.mapped - s.suffix⟩

variable {State Event Observation : Type}

def run (step : Continuation → State → Event → Observation × State)
    (c : Continuation) (state : State) : List Event → List Observation × State
  | [] => ([], state)
  | e :: es =>
    let result := step c state e
    let tail := run step c result.2 es
    (result.1 :: tail.1, tail.2)

def Agreement (a b : Site) : Prop :=
  a.fieldset ≠ b.fieldset ∧
  read true a.seed = .undefined ∧ read true b.seed = .undefined ∧
  read false a.seed ≠ read false b.seed ∧
  ∀ {S E O : Type} (step : Continuation → S → E → O × S) (init : S) (events : List E),
    run step (project a) init events = run step (project b) init events

theorem verify (a b : Site) (tag : a.fieldset ≠ b.fieldset)
    (left : read true a.seed = .undefined) (right : read true b.seed = .undefined)
    (early : read false a.seed ≠ read false b.seed)
    (same : project a = project b) : Agreement a b := by
  refine ⟨tag, left, right, early, ?_⟩
  intro S E O step init events
  rw [same]

#print axioms verify
end Parity.Interaction
