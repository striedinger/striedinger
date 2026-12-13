namespace Parity.ArrayForward

variable {Value State Event Error : Type}

inductive Result (Value State Event Error : Type) where
  | normal (value : Value) (state : State) (events : List Event)
  | abrupt (error : Error) (state : State) (events : List Event)
  | diverge (events : List Event)

abbrev Operation (V S T E : Type) := V → S → Result V S T E

inductive Lookup (V S T E : Type) where
  | found (invoke : Operation V S T E) (next : S) (events : List T)
  | abrupt (error : E) (next : S) (events : List T)
  | diverge (events : List T)

def prefixTrace (earlier : List Event) : Result Value State Event Error → Result Value State Event Error
  | .normal v s t => .normal v s (earlier ++ t)
  | .abrupt e s t => .abrupt e s (earlier ++ t)
  | .diverge t => .diverge (earlier ++ t)

def evaluate (argument : State → Value) : Lookup Value State Event Error → Result Value State Event Error
  | .found invoke next events => prefixTrace events (invoke (argument next) next)
  | .abrupt e next events => .abrupt e next events
  | .diverge events => .diverge events

theorem forwarding (initial : State) (lookup : State → Lookup Value State Event Error)
    (argument : State → Value)
    (stable : ∀ next, argument next = argument initial) :
    evaluate argument (lookup initial) =
      evaluate (fun _ => argument initial) (lookup initial) := by
  cases lookup initial with
  | found invoke next events => rw [evaluate, evaluate, stable next]
  | abrupt => rfl
  | diverge => rfl

#print axioms forwarding

end Parity.ArrayForward
