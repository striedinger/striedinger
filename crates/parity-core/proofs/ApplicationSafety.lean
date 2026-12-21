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

structure OpenCell where
  seed : Nat
  payload : Nat
  known : List Nat

def OpenCell.fill (o : OpenCell) (initial payload : Nat) (remaining : List Nat) : Cell :=
  let i := if o.seed == 0 then initial else o.seed
  let p := if o.payload == 0 then (if i < 3 then payload else i) else o.payload
  ⟨p, if i < 3 then i else 0, i, o.known ++ remaining⟩

def OpenCell.indexed (o : OpenCell) : Bool :=
  (o.payload == 0 || o.payload > 2) && checked (fun k => k != 0) o.known

theorem allChecked {α : Type} {f : α → Bool} (xs : List α)
    (h : ∀ x ∈ xs, f x = true) : checked f xs = true := by
  induction xs with
  | nil => rfl
  | cons x xs ih =>
    change (f x && checked f xs) = true
    rw [h x (List.Mem.head _), ih (fun y m => h y (List.Mem.tail _ m))]
    rfl

theorem exactDomain (s : Cell) :
    s.valid = true ↔
      (s.payload > 2 ∧ s.empty < 3 ∧ ∀ x, Reached s x → s.accepts x = true) := by
  constructor
  · intro h
    have layout := (both (both (both h).1).1)
    refine ⟨of_decide_eq_true layout.1, of_decide_eq_true layout.2, ?_⟩
    intro x hx
    cases hx with
    | start => exact (both (both h).1).2
    | update _ m => exact accepted (both h).2 _ m
  · rintro ⟨hp, he, h⟩
    have writes := allChecked (f := s.accepts) s.writes (fun y m => h y (.update .start m))
    unfold Cell.valid
    rw [decide_eq_true hp, decide_eq_true he, h s.initial .start, writes]
    rfl

theorem domains (cells : List OpenCell) (ok : checked OpenCell.indexed cells = true) :
    ∀ o ∈ cells, o.indexed = true ∧ ∀ i p more,
      let s := o.fill i p more
      s.valid = true ↔ (s.payload > 2 ∧ s.empty < 3 ∧ ∀ x, Reached s x → s.accepts x = true) :=
  fun o member => ⟨accepted ok o member, fun _ _ _ => exactDomain _⟩

def wrongEmpty (e : Nat) : List Nat → Bool
  | [] => false
  | x :: xs => (decide (x ≤ 2) && x != e) || wrongEmpty e xs

theorem incompatibleEmpty (p e : Nat) (hp : 2 < p) (xs : List Nat)
    (bad : wrongEmpty e xs = true)
    (ok : checked (fun x => x != 0 && (x == p || x == e)) xs = true) : False := by
  induction xs with
  | nil => contradiction
  | cons x xs ih =>
    have parts := both ok
    change ((decide (x ≤ 2) && x != e) || wrongEmpty e xs) = true at bad
    cases h : (decide (x ≤ 2) && x != e) with
    | false =>
      rw [h] at bad
      exact ih bad parts.2
    | true =>
      have lt := Nat.lt_of_le_of_lt (of_decide_eq_true (both h).1) hp
      have allowed := (both parts.1).2
      cases he : (x == e) with
      | true =>
        have differs := (both h).2
        change (!(x == e)) = true at differs
        rw [he] at differs
        contradiction
      | false =>
        rw [he, Bool.or_false] at allowed
        exact Nat.ne_of_lt lt (Nat.eq_of_beq_eq_true allowed)

def Cell.conflict (s : Cell) : Bool :=
  !s.valid && (s.payload != 0 || wrongEmpty s.empty s.writes)

theorem rejected (cells : List Cell) (ok : checked Cell.conflict cells = true) :
    ∀ s ∈ cells, s.valid = false ∧
      (s.payload = 0 → ∀ p, 2 < p → { s with payload := p }.valid = false) := by
  intro s member
  have failed := both (accepted ok s member)
  constructor
  · have neg := failed.1
    cases h : s.valid with
    | false => rfl
    | true => rw [h] at neg; contradiction
  intro missing p hp
  have mismatch := failed.2
  rw [missing] at mismatch
  cases h : ({ s with payload := p } : Cell).valid with
  | false => rfl
  | true => exact False.elim (incompatibleEmpty p s.empty hp s.writes mismatch (both h).2)

end ParityApplication
