namespace Parity.FunctionInstantiation

inductive Formal where
  | required
  | initialized

structure State where
  count : Nat
  stopped : Bool

def appendFormal (s : State) : Formal → State
  | .required => if s.stopped then s else ⟨s.count + 1, false⟩
  | .initialized => ⟨s.count, true⟩

def prefixCount : List Formal → Nat
  | [] => 0
  | .required :: tail => prefixCount tail + 1
  | .initialized :: _ => 0

theorem stopped (xs : List Formal) (n : Nat) :
    xs.foldl appendFormal ⟨n, true⟩ = ⟨n, true⟩ := by
  induction xs with
  | nil => rfl
  | cons x _ ih => cases x <;> exact ih

theorem count (xs : List Formal) (n : Nat) :
    (xs.foldl appendFormal ⟨n, false⟩).count = n + prefixCount xs := by
  induction xs generalizing n with
  | nil => rfl
  | cons x tail ih =>
    cases x with
    | initialized => exact congrArg State.count (stopped tail n)
    | required =>
      change (tail.foldl appendFormal ⟨n + 1, false⟩).count = n + (prefixCount tail + 1)
      rw [ih, Nat.add_assoc, Nat.add_comm 1]

theorem length (xs : List Formal) :
    (xs.foldl appendFormal ⟨0, false⟩).count = prefixCount xs := by
  rw [count, Nat.zero_add]

inductive Kind where
  | ordinary
  | asynchronous
  | generator
  | asyncGenerator

structure Declaration where
  name : String
  kind : Kind
  parameters : List Formal
  rest : Bool

structure Observation where
  name : String
  kind : Kind
  arity : Nat
  ownPrototype : Bool

def prototype : Kind → Bool
  | .asynchronous => false
  | .ordinary => true
  | .generator => true
  | .asyncGenerator => true

def observe (d : Declaration) : Observation :=
  ⟨d.name, d.kind, (d.parameters.foldl appendFormal ⟨0, false⟩).count, prototype d.kind⟩

def model (d : Declaration) : Observation :=
  ⟨d.name, d.kind, prefixCount d.parameters, prototype d.kind⟩

theorem agrees (d : Declaration) : observe d = model d := by
  exact congrArg (fun n => Observation.mk d.name d.kind n (prototype d.kind)) (length d.parameters)

theorem distinguished {a b : Declaration} (h : model a ≠ model b) :
    observe a ≠ observe b := by
  exact fun equality => h ((agrees a).symm.trans (equality.trans (agrees b)))

#print axioms stopped
#print axioms count
#print axioms length
#print axioms agrees
#print axioms distinguished
end Parity.FunctionInstantiation
