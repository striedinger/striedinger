namespace Parity.Paths

abbrev Values := Nat → Bool

structure Program where
  visit : Nat → Values → Bool
  decide : Values → Bool

inductive Outcome (State Stop : Type) where
  | normal (truth : Bool) (state : State)
  | stopped (reason : Stop)

variable {State Stop : Type}

def run (p : Program) (step : Nat → State → Outcome State Stop) :
    List Nat → Values → State → Outcome State Stop
  | [], values, state => .normal (p.decide values) state
  | i :: rest, values, state =>
    if p.visit i values then
      match step i state with
      | .normal truth next =>
        run p step rest (fun j => if j == i then truth else values j) next
      | .stopped reason => .stopped reason
    else run p step rest values state

theorem preserve (a b : Program)
    (visits : ∀ i values, a.visit i values = b.visit i values)
    (decision : ∀ values, a.decide values = b.decide values)
    (step : Nat → State → Outcome State Stop)
    (order : List Nat) (values : Values) (state : State) :
    run a step order values state = run b step order values state := by
  induction order generalizing values state with
  | nil => rw [run, run, decision]
  | cons i rest ih =>
    rw [run, run, visits]
    cases b.visit i values with
    | false => exact ih _ _
    | true =>
      cases step i state with
      | normal => exact ih _ _
      | stopped => rfl

#print axioms preserve

end Parity.Paths
