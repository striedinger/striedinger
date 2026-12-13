namespace Parity.Discard

inductive Outcome (V S T : Type) where
  | normal (parameter : V) (state : S) (trace : T)
  | returned (value : V) (state : S) (trace : T)
  | thrown (error : V) (state : S) (trace : T)
  | diverges (trace : T)
  | cutoff (trace : T)

inductive Observation (V S T : Type) where
  | completed (state : S) (trace : T)
  | thrown (error : V) (state : S) (trace : T)
  | diverges (trace : T)
  | cutoff (trace : T)

variable {I V S T : Type}

def finish (undef : V) (added : Bool) : Outcome V S T → Outcome V S T
  | .normal p s t => .returned (match added with | true => p | false => undef) s t
  | .returned v s t => .returned v s t
  | .thrown e s t => .thrown e s t
  | .diverges t => .diverges t
  | .cutoff t => .cutoff t

def discard : Outcome V S T → Observation V S T
  | .normal _ s t | .returned _ s t => .completed s t
  | .thrown e s t => .thrown e s t
  | .diverges t => .diverges t
  | .cutoff t => .cutoff t

inductive Frame (I V S T : Type) where
  | done (result : Outcome V S T)
  | invoke (input : I) (resume : Observation V S T → Frame I V S T)

def evaluate (sub : I → Observation V S T) : Frame I V S T → Outcome V S T
  | .done result => result
  | .invoke i resume => evaluate sub (resume (sub i))

theorem agree (left right : I → Observation V S T) (h : ∀ i, left i = right i)
    (frame : Frame I V S T) : evaluate left frame = evaluate right frame := by
  induction frame with
  | done => rfl
  | invoke i resume ih =>
    rw [evaluate, evaluate, h]
    exact ih _

def run (body : I → Frame I V S T) (undef : V) (initial : T) (added : Bool) :
    Nat → I → Observation V S T
  | 0, _ => .cutoff initial
  | n + 1, i => discard (finish undef added (evaluate (run body undef initial added n) (body i)))

theorem sameCalls (body : I → Frame I V S T) (undef : V) (initial : T)
    (depth : Nat) (i : I) :
    run body undef initial false depth i = run body undef initial true depth i := by
  induction depth generalizing i with
  | zero => rfl
  | succ n ih =>
    rw [run, run, agree _ _ ih]
    cases evaluate (run body undef initial true n) (body i) <;> rfl

#print axioms sameCalls

end Parity.Discard
