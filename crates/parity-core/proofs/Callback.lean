namespace Parity.Callback

inductive Body (V S T : Type) where
  | normal (state : S) (trace : T)
  | returned (value : V) (state : S) (trace : T)
  | thrown (value : V) (state : S) (trace : T)
  | diverges (trace : T)

inductive Observation (V S T : Type) where
  | result (value : V) (state : S) (trace : T)
  | exception (value : V) (state : S) (trace : T)
  | diverges (trace : T)

inductive Tail where
  | fallthrough
  | bareReturn
  | returnUndefined

variable {V S T : Type}

def appendTail (undef : V) (tail : Tail) : Body V S T → Body V S T
  | .normal s t =>
    match tail with
    | .fallthrough => .normal s t
    | .bareReturn => .returned undef s t
    | .returnUndefined => .returned undef s t
  | .returned v s t => .returned v s t
  | .thrown e s t => .thrown e s t
  | .diverges t => .diverges t

def finish (undef : V) : Body V S T → Observation V S T
  | .normal s t => .result undef s t
  | .returned v s t => .result v s t
  | .thrown e s t => .exception e s t
  | .diverges t => .diverges t

theorem sameCompletion (undef : V) (left right : Tail) (body : Body V S T) :
    finish undef (appendTail undef left body) = finish undef (appendTail undef right body) := by
  cases body <;> cases left <;> cases right <;> rfl

abbrev History (V S T : Type) := List (Observation V S T)

def advance (more : History V S T → History V S T)
    (history : History V S T) (obs : Observation V S T) :=
  match obs with
  | .diverges _ => obs :: history
  | .result _ _ _ => more (obs :: history)
  | .exception _ _ _ => more (obs :: history)

def step (undef : V) (tail : Tail) (more : History V S T → History V S T)
    (history : History V S T) (body : Option (Body V S T)) :=
  match body with
  | none => history
  | some b => advance more history (finish undef (appendTail undef tail b))

def run (undef : V) (tail : Tail)
    (next : History V S T → Option (Body V S T)) :
    Nat → History V S T → History V S T
  | 0, history => history
  | fuel + 1, history =>
    step undef tail (run undef tail next fuel) history (next history)

theorem sameHistory (undef : V) (left right : Tail)
    (next : History V S T → Option (Body V S T)) (fuel : Nat) (history : History V S T) :
    run undef left next fuel history = run undef right next fuel history := by
  induction fuel generalizing history with
  | zero => rfl
  | succ fuel ih =>
    change step undef left (run undef left next fuel) history (next history) =
      step undef right (run undef right next fuel) history (next history)
    cases next history with
    | none => rfl
    | some body =>
      change advance (run undef left next fuel) history (finish undef (appendTail undef left body)) =
        advance (run undef right next fuel) history (finish undef (appendTail undef right body))
      rw [sameCompletion undef left right body]
      cases finish undef (appendTail undef right body) with
      | diverges => rfl
      | result => exact ih _
      | exception => exact ih _

#print axioms sameHistory

end Parity.Callback
