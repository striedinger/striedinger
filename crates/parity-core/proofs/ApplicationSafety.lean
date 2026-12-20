import Std

set_option maxRecDepth 4096

namespace ParityApplication

def checked {α : Type} (f : α → Bool) : List α → Bool
  | [] => true
  | x :: xs => f x && checked f xs

theorem both {x y : Bool} (h : (x && y) = true) : x = true ∧ y = true := by
  cases x <;> cases y <;> first | contradiction | exact ⟨rfl, rfl⟩

theorem accepted {α : Type} {f : α → Bool} {xs : List α}
    (ok : checked f xs = true) (x : α) (member : x ∈ xs) : f x = true := by
  induction member with
  | head => exact (both ok).1
  | tail _ _ ih => exact ih (both ok).2

structure Cell where
  payload : Nat
  empty : Nat
  initial : Nat
  writes : List Nat

def Cell.accepts (s : Cell) (x : Nat) : Bool :=
  x != 0 && (x == s.payload || x == s.empty)

def Cell.valid (s : Cell) : Bool :=
  s.payload > 2 && s.empty < 3 && s.accepts s.initial && checked s.accepts s.writes

inductive Reached (s : Cell) : Nat → Prop where
  | start : Reached s s.initial
  | update {x y} : Reached s x → y ∈ s.writes → Reached s y

theorem invariant (cells : List Cell) (ok : checked Cell.valid cells = true) :
    ∀ s ∈ cells, ∀ x, Reached s x → s.accepts x = true := by
  intro s member x reached
  have valid := accepted ok s member
  have writes := (both valid).2
  have initial := (both (both valid).1).2
  cases reached with
  | start => exact initial
  | update _ m => exact accepted writes _ m

abbrev Edge := Nat × Nat

def descends (e : Edge) : Bool := decide (e.2 < e.1)

inductive Path (edges : List Edge) : Nat → Nat → Prop where
  | single {i j} : (i, j) ∈ edges → Path edges i j
  | extend {i j k} : Path edges i j → (j, k) ∈ edges → Path edges i k

theorem acyclic (edges : List Edge) (ok : checked descends edges = true) :
    ∀ i, ¬ Path edges i i := by
  have step : ∀ i j, (i,j) ∈ edges → j < i := by
    intro i j member
    exact of_decide_eq_true (accepted ok (i,j) member)
  have smaller : ∀ i j, Path edges i j → j < i := by
    intro i j path
    induction path with
    | single m => exact step _ _ m
    | extend _ m ih => exact Nat.lt_trans (step _ _ m) ih
  intro i loop
  exact Nat.lt_irrefl i (smaller i i loop)

end ParityApplication
