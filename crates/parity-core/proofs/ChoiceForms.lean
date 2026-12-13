namespace Parity.Choices

inductive Event (Input : Type) where
  | pick (index : Nat)
  | edit (value : Input)

variable {Input State Output : Type}

def picks : List (Event Input) → List Nat
  | [] => []
  | .edit _ :: rest => picks rest
  | .pick i :: rest => i :: picks rest

def form (c : Control) (update : State → Nat → Input → State) (view : State → Nat → Output)
    (data : State) (mode : Nat) : List (Event Input) → List Output
  | [] => [view data mode]
  | .edit v :: rest => view data mode :: form c update view (update data mode v) mode rest
  | .pick i :: rest => view data mode :: form c update view data (advance c mode i) rest

def Agreement (a b : Control) : Prop :=
  ∀ {I S O : Type} (update : S → Nat → I → S) (view : S → Nat → O) (data : S)
    (events : List (Event I)) (_ : ∀ i ∈ picks events, i ∈ List.range a.labels.length),
    form a update view data a.initial events = form b update view data b.initial events

theorem composition (a b : Control) (initial : a.initial = b.initial)
    (same : ∀ events : List Nat, (∀ i ∈ events, i ∈ List.range a.labels.length) →
      run a a.initial events = run b b.initial events) : Agreement a b := by
  intro I S O update view data events valid
  have lift : ∀ (d : S) (x y : Nat), x = y → run a x (picks events) = run b y (picks events) →
      form a update view d x events = form b update view d y events := by
    clear valid
    induction events with
    | nil =>
      intro d x y eq _
      cases eq
      rfl
    | cons e rest ih =>
      intro d x y eq equal
      cases eq
      cases e with
      | edit v =>
        exact congrArg (List.cons (view d x)) (ih (update d x v) x x rfl equal)
      | pick i =>
        change (pressed a x, notice a x i) :: run a (advance a x i) (picks rest) =
          (pressed b x, notice b x i) :: run b (advance b x i) (picks rest) at equal
        have parts := List.cons.inj equal
        have next : advance a x i = advance b x i :=
          congrArg (fun v : Option Nat => v.getD x) (congrArg Prod.snd parts.1)
        exact congrArg (List.cons (view d x)) (ih d _ _ next parts.2)
  exact lift data a.initial b.initial initial (same _ valid)

#print axioms composition

end Parity.Choices
