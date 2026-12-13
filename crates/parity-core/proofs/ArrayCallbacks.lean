namespace Parity.ArrayCallbacks

variable {Value State Result Error Event : Type}

inductive Action (Value State Result : Type) where
  | done (result : Result)
  | invoke (value : Value) (index : Value) (receiver : Value)
      (resume : Value → State → Action Value State Result)

inductive Outcome (Value State Error Event : Type) where
  | normal (value : Value) (state : State) (events : List Event)
  | abrupt (error : Error) (state : State) (events : List Event)
  | diverge (events : List Event)

abbrev Target (V S E T : Type) := V → S → Outcome V S E T

def dispatch (wrapped : Bool) (target : Target Value State Error Event)
    (value : Value) (index : Value) (receiver : Value) (state : State) :=
  let args := if wrapped then [value] else [value, index, receiver]
  target (args.headD value) state

def run (wrapped : Bool) (target : Target Value State Error Event)
    (action : Action Value State Result) (state : State) (trace : List Event) :
    Outcome Result State Error Event :=
  match action with
  | .done result => .normal result state trace
  | .invoke value index receiver resume =>
    match dispatch wrapped target value index receiver state with
    | .normal output next events =>
      run wrapped target (resume output next) next (trace ++ events)
    | .abrupt error next events => .abrupt error next (trace ++ events)
    | .diverge events => .diverge (trace ++ events)

theorem forwarding (target : Target Value State Error Event)
    (action : Action Value State Result) (state : State) (trace : List Event) :
    run false target action state trace = run true target action state trace := by
  induction action generalizing state trace with
  | done => rfl
  | invoke v i a resume ih =>
    rw [run, run]
    have left : dispatch false target v i a state = target v state := rfl
    have right : dispatch true target v i a state = target v state := rfl
    rw [left, right]
    cases target v state with
    | normal out next events => exact ih out next next (trace ++ events)
    | abrupt => rfl
    | diverge => rfl

#print axioms forwarding

end Parity.ArrayCallbacks
