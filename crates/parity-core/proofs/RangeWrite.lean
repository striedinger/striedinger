namespace Parity.RangeWrite

inductive Owner where
  | parent
  | child

structure State where
  parentNow : Nat
  childValue : Nat

def write (target : Owner) (s : State) (v : Nat) : State :=
  match target with
  | .parent => {s with parentNow := v}
  | .child => {s with childValue := v}

def read (owner : Owner) (s : State) : Nat :=
  match owner with
  | .parent => s.parentNow
  | .child => s.childValue

def run (owner target : Owner) (s : State) : List Nat → List Nat
  | [] => []
  | v :: vs =>
    let next := write target s v
    read owner next :: run owner target next vs

def update (owner target : Owner) (initial v : Nat) : Nat :=
  match owner with
  | .parent => match target with
    | .parent => v
    | .child => initial
  | .child => match target with
    | .parent => initial
    | .child => v

def predict (owner target : Owner) (initial : Nat) : List Nat → List Nat
  | [] => []
  | v :: vs =>
    let now := update owner target initial v
    now :: predict owner target now vs

theorem traceCorrect (owner target : Owner) (s : State) (vs : List Nat) :
    run owner target s vs = predict owner target (read owner s) vs := by
  induction vs generalizing s with
  | nil => rfl
  | cons v vs ih =>
    have tail := ih (write target s v)
    cases owner <;> cases target <;> exact congrArg (List.cons _) tail

theorem agreement (s : State) (vs : List Nat) :
    run .parent .parent s vs = run .child .parent s vs ↔
    ∀ v ∈ vs, v = s.childValue := by
  induction vs generalizing s with
  | nil =>
    constructor
    · intro _ v mem
      cases mem
    · intro _
      rfl
  | cons v vs ih =>
    let next := write .parent s v
    change (v :: run .parent .parent next vs = s.childValue :: run .child .parent next vs) ↔ _
    constructor
    · intro eq x mem
      have pair := List.cons.inj eq
      cases mem with
      | head => exact pair.1
      | tail _ h => exact (ih next).mp pair.2 x h
    · intro all
      exact congr (congrArg List.cons (all v (.head _))) ((ih next).mpr (fun x h => all x (.tail _ h)))

#print axioms traceCorrect
#print axioms agreement

end Parity.RangeWrite
