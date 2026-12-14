namespace Parity.AsyncExit

inductive Exit where
  | returned
  | thrown

inductive Reply (V S : Type) where
  | normal (value : V) (state : S)
  | abrupt (reason : V) (state : S)
  | suspended (state : S)

inductive Action (V S : Type) where
  | resolve (value : V) (state : S)
  | reject (reason : V) (state : S)
  | pending (state : S)

variable {V S : Type}

def finish (exit : Exit) : Reply V S → Action V S
  | .normal v s => match exit with
    | .returned => .resolve v s
    | .thrown => .reject v s
  | .abrupt e s => .reject e s
  | .suspended s => .pending s

def evaluate (wait : V → S → Reply V S) : Nat → V → S → Reply V S
  | 0, v, s => .normal v s
  | n + 1, v, s =>
    match evaluate wait n v s with
    | .normal w t => wait w t
    | .abrupt e t => .abrupt e t
    | .suspended t => .suspended t

def run (wait : V → S → Reply V S) (exit : Exit) : Nat → V → S → Action V S
  | 0, v, s => finish exit (.normal v s)
  | n + 1, v, s =>
    match wait v s with
    | .normal w t => run wait exit n w t
    | .abrupt e t => .reject e t
    | .suspended t => .pending t

theorem unroll (wait : V → S → Reply V S) (n : Nat) (v : V) (s : S) :
    evaluate wait (n+1) v s =
      match wait v s with
      | .normal w t => evaluate wait n w t
      | .abrupt e t => Reply.abrupt e t
      | .suspended t => Reply.suspended t := by
  induction n with
  | zero =>
    change wait v s = _
    cases wait v s <;> rfl
  | succ n ih =>
    rw [evaluate, ih]
    cases wait v s <;> rfl

theorem sound (wait : V → S → Reply V S) (exit : Exit) (n : Nat)
    (v w : V) (s : S) (same : v = w) :
    finish exit (evaluate wait n v s) = run wait exit n w s := by
  subst w
  induction n generalizing v s with
  | zero => rfl
  | succ n ih =>
    rw [unroll, run]
    cases wait v s with
    | normal x t => exact ih x t
    | abrupt => rfl
    | suspended => rfl

def tick (v : V) (round : Nat) : Reply V Nat := .normal v (round + 1)

theorem primitive (exit : Exit) (n : Nat) (v : V) :
    finish exit (evaluate tick n v 0) = finish exit (.normal v n) := by
  have h : evaluate tick n v 0 = .normal v n := by
    induction n with
    | zero => rfl
    | succ n ih => rw [evaluate, ih]; rfl
  exact congrArg (finish exit) h

#print axioms sound
#print axioms primitive

end Parity.AsyncExit
