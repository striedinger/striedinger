namespace Parity.Initialization

abbrev Id := Nat
abbrev Visited := Id → Bool

inductive Forest where
  | done
  | branch (root : Id) (dependencies siblings : Forest)

def mark (seen : Visited) (id : Id) : Visited :=
  fun k => k == id || seen k

def schedule (inert : Id → Bool) : Forest → Visited → Visited × List Id
  | .done, seen => (seen, [])
  | .branch i deps rest, seen =>
    if seen i then schedule inert rest seen
    else
      let (visited, earlier) := schedule inert deps (mark seen i)
      let (final, later) := schedule inert rest visited
      (final, earlier ++ (if inert i then later else i :: later))

inductive Outcome (S E : Type) where
  | normal (state : S)
  | abrupt (state : S) (error : E)
  | diverges (events : E)

variable {S E : Type}
abbrev Step (S E : Type) := Id → S → Outcome S E

def advance (step : Step S E) (i : Id) : Outcome S E → Outcome S E
  | .normal s => step i s
  | .abrupt s e => .abrupt s e
  | .diverges t => .diverges t

def run (step : Step S E) : List Id → Outcome S E → Outcome S E
  | [], s => s
  | i :: rest, s => run step rest (advance step i s)

def evaluate (step : Step S E) : Forest → Visited → Outcome S E → Visited × Outcome S E
  | .done, seen, s => (seen, s)
  | .branch i deps rest, seen, s =>
    if seen i then evaluate step rest seen s
    else
      let (visited, before) := evaluate step deps (mark seen i) s
      evaluate step rest visited (advance step i before)

theorem append (step : Step S E) (xs ys : List Id) (s : Outcome S E) :
    run step (xs ++ ys) s = run step ys (run step xs s) := by
  induction xs generalizing s with
  | nil => rfl
  | cons i _ ih => exact ih (advance step i s)

def Silent (step : Step S E) (inert : Id → Bool) :=
  ∀ i, inert i = true → ∀ s, step i s = .normal s

theorem skip (step : Step S E) (inert : Id → Bool) (h : Silent step inert)
    (i : Id) (hi : inert i = true) (s : Outcome S E) : advance step i s = s := by
  cases s with
  | normal state => exact h i hi state
  | abrupt _ _ | diverges _ => rfl

theorem compile (step : Step S E) (inert : Id → Bool) (h : Silent step inert)
    (forest : Forest) (seen : Visited) (s : Outcome S E) :
    evaluate step forest seen s =
      ((schedule inert forest seen).1, run step (schedule inert forest seen).2 s) := by
  induction forest generalizing seen s with
  | done => rfl
  | branch i deps rest left right =>
    rw [evaluate, schedule]
    split
    · exact right seen s
    · rw [left]
      dsimp only
      rw [right, append]
      split
      · rename_i hi
        rw [skip step inert h i hi]
      · rfl

theorem equivalent (step : Step S E) (inert : Id → Bool) (h : Silent step inert)
    (a b : Forest) (s : Outcome S E)
    (same : (schedule inert a (fun _ => false)).2 = (schedule inert b (fun _ => false)).2) :
    (evaluate step a (fun _ => false) s).2 = (evaluate step b (fun _ => false) s).2 := by
  rw [compile step inert h, compile step inert h, same]

end Parity.Initialization

#print axioms Parity.Initialization.compile
#print axioms Parity.Initialization.equivalent
