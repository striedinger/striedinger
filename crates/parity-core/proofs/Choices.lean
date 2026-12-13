namespace Parity.Choices

structure Control where
  labels : List Nat
  initial : Nat
  pressedEq : Bool
  notifyEq : Bool
  notifyOther : Bool
  useCurrent : Bool

def pressed (c : Control) (s : Nat) : List Bool :=
  c.labels.map fun v => (v == s) == c.pressedEq

private def label (fallback : Nat) : List Nat → Nat → Nat
  | [], _ => fallback
  | x :: _, 0 => x
  | _ :: xs, i + 1 => label fallback xs i

def notice (c : Control) (s i : Nat) : Option Nat :=
  let v := label s c.labels i
  let send := if v == s then c.notifyEq else c.notifyOther
  if send then some (if c.useCurrent then s else v) else none

def advance (c : Control) (s i : Nat) : Nat :=
  (notice c s i).getD s

def run (c : Control) (s : Nat) : List Nat → List (List Bool × Option Nat)
  | [] => [(pressed c s, none)]
  | i :: rest => (pressed c s, notice c s i) :: run c (advance c s i) rest

abbrev Relation := List (Nat × Nat)

private theorem both {x y : Bool} (h : (x && y) = true) : x = true ∧ y = true := by
  cases x <;> cases y <;> first | exact ⟨rfl, rfl⟩ | contradiction

private theorem each {α : Type} {xs : List α} {f : α → Bool}
    (h : xs.all f = true) (x : α) (mem : x ∈ xs) : f x = true := by
  induction xs with
  | nil => cases mem
  | cons a tail ih =>
    have pair := both (x := f a) (y := tail.all f) h
    cases mem with
    | head => exact pair.1
    | tail _ rest => exact ih pair.2 rest

def linked (x : Nat × Nat) : Relation → Bool
  | [] => false
  | y :: ys => if x = y then true else linked x ys

private theorem inside (x : Nat × Nat) (xs : Relation) (h : linked x xs = true) : x ∈ xs := by
  induction xs with
  | nil => contradiction
  | cons y ys ih =>
    change (if x = y then true else linked x ys) = true at h
    cases decEq x y with
    | isTrue eq => cases eq; exact .head _
    | isFalse ne => exact .tail _ (ih ((ite_eq_right ne).symm.trans h))

def consistent (a b : Control) (r : Relation) (p : Nat × Nat) : Bool :=
  decide (pressed a p.1 = pressed b p.2) &&
    (List.range a.labels.length).all fun i =>
      decide (notice a p.1 i = notice b p.2 i) &&
      linked (advance a p.1 i, advance b p.2 i) r

def accepts (a b : Control) (r : Relation) : Bool :=
  (a.labels.length == b.labels.length) &&
  linked (a.initial, b.initial) r &&
  r.all (consistent a b r)

theorem traces (a b : Control) (r : Relation) (checked : accepts a b r = true)
    (events : List Nat) (valid : ∀ i ∈ events, i ∈ List.range a.labels.length) :
    run a a.initial events = run b b.initial events := by
  have checks := both checked
  have same : ∀ x y, (x, y) ∈ r → run a x events = run b y events := by
    induction events with
    | nil =>
      intro x y member
      have row := both (each checks.2 (x,y) member)
      have labels : pressed a x = pressed b y := of_decide_eq_true row.1
      change [(pressed a x, none)] = [(pressed b y, none)]
      rw [labels]
    | cons i rest ih =>
      intro x y member
      have row := both (each checks.2 (x,y) member)
      have labels : pressed a x = pressed b y := of_decide_eq_true row.1
      have index := valid i (.head _)
      have pair := both (each row.2 i index)
      have output : notice a x i = notice b y i := of_decide_eq_true pair.1
      have linked : (advance a x i, advance b y i) ∈ r := inside _ _ pair.2
      have tail := ih (fun j mem => valid j (.tail _ mem)) _ _ linked
      change (pressed a x, notice a x i) :: run a (advance a x i) rest = (pressed b y, notice b y i) :: run b (advance b y i) rest
      exact congr (congrArg List.cons (congr (congrArg Prod.mk labels) output)) tail
  exact same _ _ (inside _ _ (both checks.1).2)

#print axioms traces

end Parity.Choices
