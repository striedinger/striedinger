namespace Parity.Reaction

inductive Op where
  | thenCall (success failure : Option Nat)
  | catchCall (failure : Nat)
  | wait
  | applyHandler (slot : Nat)
  | resolve

inductive Outcome (V S : Type) where
  | normal (value : V) (state : S)
  | abrupt (reason : V) (state : S)
  | pending (state : S)

inductive Expr (V : Type) where
  | value (v : V)
  | wrap (op : Op) (inner : Expr V)

variable {V S : Type}
abbrev Transition (V S : Type) := Op → V → S → Outcome V S

def next (step : Transition V S) (op : Op) : Outcome V S → Outcome V S
  | .normal v s => step op v s
  | .abrupt e s => .abrupt e s
  | .pending s => .pending s

def evaluate (step : Transition V S) (s : S) : Expr V → Outcome V S
  | .value v => .normal v s
  | .wrap op inner => next step op (evaluate step s inner)

def flatten : Expr V → List Op → List Op
  | .value _, tail => tail
  | .wrap op inner, tail => flatten inner (op :: tail)

def operand : Expr V → V
  | .value v => v
  | .wrap _ inner => operand inner

def run (step : Transition V S) : List Op → Outcome V S → Outcome V S
  | [], current => current
  | op :: rest, current => run step rest (next step op current)

theorem compile (step : Transition V S) (s : S) (e : Expr V) (tail : List Op) :
    run step (flatten e tail) (.normal (operand e) s) =
      run step tail (evaluate step s e) := by
  induction e generalizing tail with
  | value => rfl
  | wrap op inner ih => exact ih (op :: tail)

theorem sound (step : Transition V S) (s : S) (left right : Expr V)
    (value : operand left = operand right)
    (plan : flatten left [] = flatten right []) :
    evaluate step s left = evaluate step s right := by
  change run step [] (evaluate step s left) = run step [] (evaluate step s right)
  rw [← compile, ← compile step s right, value, plan]

def ready {α : Type} : List α → Nat
  | [] => 0
  | _ :: reactions => ready reactions + 1

def both : Nat → Nat → Nat
  | 0, y => y
  | x + 1, 0 => x + 1
  | x + 1, y + 1 => both x y + 1

def forecast : Nat → Nat
  | 0 => 2
  | n + 1 => n + 2

theorem schedule {α : Type} (links : List α) :
    both 1 (ready links) + 1 = forecast links.length := by
  have h : ready links = links.length := by
    induction links with
    | nil => rfl
    | cons _ rest ih => exact congrArg Nat.succ ih
  rw [h]
  cases links.length <;> rfl

#print axioms sound
#print axioms schedule

end Parity.Reaction
