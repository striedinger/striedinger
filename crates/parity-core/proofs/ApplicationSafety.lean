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

inductive Interleaved {n : Nat} (table : Fin n → Cell) : (Fin n → Nat) → Prop where
  | start : Interleaved table (fun i => (table i).initial)
  | write {before : Fin n → Nat} (i : Fin n) (y : Nat) :
      Interleaved table before → y ∈ (table i).writes →
      Interleaved table (fun j => if j = i then y else before j)

theorem productInvariant (cells : List Cell)
    (single : ∀ s ∈ cells, ∀ x, Reached s x → s.accepts x = true)
    {n : Nat} (table : Fin n → Cell) (listed : ∀ i, table i ∈ cells)
    (after : Fin n → Nat) (run : Interleaved table after) :
    ∀ i, (table i).accepts (after i) = true := by
  have reachable : ∀ i, Reached (table i) (after i) := by
    induction run with
    | start => exact fun i => .start
    | write i y _ member ih =>
      intro j
      dsimp only
      split
      next equal =>
        subst j
        exact .update (ih i) member
      next =>
        exact ih j
  exact fun i => single _ (listed i) _ (reachable i)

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
  deriving DecidableEq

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

def Cell.noCompletion (s : Cell) : Prop :=
  ∀ (p : Nat) (ws : List Nat), (s.payload = 0 ∨ p = s.payload) →
    (∀ x ∈ s.writes, x ∈ ws) → { s with payload := p, writes := ws }.valid = false

theorem noCompletion (cells : List Cell) (ok : checked Cell.conflict cells = true) :
    ∀ s ∈ cells, s.noCompletion := by
  intro s member p ws compatible includes
  have bad := rejected cells ok s member
  cases h : ({ s with payload := p, writes := ws } : Cell).valid with
  | false => rfl
  | true =>
    have layout := (both h).1
    have hp : 2 < p := of_decide_eq_true (both (both layout).1).1
    have invalid : ({ s with payload := p } : Cell).valid = false := by
      cases compatible with
      | inl missing => exact bad.2 missing p hp
      | inr same => subst p; exact bad.1
    have known := allChecked (xs := s.writes) (f := { s with payload := p }.accepts)
      (fun x m => accepted (both h).2 x (includes x m))
    have valid : ({ s with payload := p } : Cell).valid = true := by
      change (_ && checked _ s.writes) = true
      rw [known, Bool.and_true]
      exact layout
    rw [invalid] at valid
    contradiction

inductive InputOp where
  | assign
  | dispatch
  | add

structure InputCell where
  initial : Nat
  known : List Nat
  pending : List InputOp

def InputCell.valid (c : InputCell) : Bool :=
  (c.initial == 3 || c.initial == 4 || c.initial == 5 || c.initial == 8) &&
    checked (fun k => k == c.initial) c.known &&
    checked (fun op => match op with
      | .add => c.initial == 3 || c.initial == 8
      | .assign => true
      | .dispatch => true) c.pending

def numericScalar (k : Nat) : Bool := k == 1 || k == 2 || k == 3 || k == 5

def InputOp.admits (op : InputOp) (prior arg : Nat) : Bool :=
  match op with
  | .assign | .dispatch => arg == prior
  | .add => (prior == 3 && numericScalar arg) || (prior == 8 && arg == 8)

def InputOp.result (op : InputOp) (prior arg : Nat) : Nat :=
  match op with
  | .assign | .dispatch => arg
  | .add =>
      if prior == 4 || arg == 4 then 4
      else if numericScalar prior && numericScalar arg then 3
      else if prior == 8 && arg == 8 then 8
      else 0

inductive InputReached (c : InputCell) : Nat → Prop where
  | start : InputReached c c.initial
  | known {k prev} : InputReached c prev → k ∈ c.known → InputReached c k
  | supplied {op : InputOp} {arg prev} :
      InputReached c prev → op ∈ c.pending → op.admits c.initial arg = true →
      InputReached c (op.result prev arg)

theorem eitherTrue {a b : Bool} (h : (a || b) = true) : a = true ∨ b = true := by
  cases a <;> cases b <;> first | contradiction | exact Or.inl rfl | exact Or.inr rfl

theorem admittedResult (op : InputOp) (p x : Nat) (h : op.admits p x = true) :
    op.result p x = p := by
  cases op with
  | assign => exact Nat.eq_of_beq_eq_true (n := x) h
  | dispatch => exact Nat.eq_of_beq_eq_true (n := x) h
  | add =>
    have admitted : ((p == 3 && numericScalar x) || (p == 8 && x == 8)) = true := h
    cases eitherTrue admitted with
    | inr big =>
      have hp := Nat.eq_of_beq_eq_true (both big).1
      have hx := Nat.eq_of_beq_eq_true (both big).2
      rw [hp, hx]
      rfl
    | inl num =>
      have hp := Nat.eq_of_beq_eq_true (both num).1
      rw [hp]
      have scalar : (((x == 1 || x == 2) || x == 3) || x == 5) = true := (both num).2
      cases eitherTrue scalar with
      | inr k => rw [Nat.eq_of_beq_eq_true k]; rfl
      | inl rest =>
        cases eitherTrue rest with
        | inr k => rw [Nat.eq_of_beq_eq_true k]; rfl
        | inl pair =>
          cases eitherTrue pair with
          | inr k => rw [Nat.eq_of_beq_eq_true k]; rfl
          | inl k => rw [Nat.eq_of_beq_eq_true k]; rfl

theorem inputInvariant (cells : List InputCell) (ok : checked InputCell.valid cells = true) :
    ∀ c ∈ cells, ∀ x, InputReached c x → x = c.initial := by
  intro c member x path
  have good := accepted ok c member
  have writes := (both (both good).1).2
  induction path with
  | start => rfl
  | known _ m _ => exact Nat.eq_of_beq_eq_true (accepted writes _ m)
  | supplied _ _ h ih =>
    rw [ih]
    exact admittedResult _ _ _ h

inductive SetterAction where
  | data (kind : Nat)
  | updater (run : Nat → Option Nat)

def SetterAction.apply (a : SetterAction) (previous : Nat) : Option Nat :=
  match a with
  | .data k => some k
  | .updater run => run previous

def SetterAction.preserves (a : SetterAction) (s : Cell) : Prop :=
  ∀ p k, s.accepts p = true → a.apply p = some k → s.accepts k = true

inductive SetterReached (s : Cell) (actions : SetterAction → Prop) : Nat → Prop where
  | start : SetterReached s actions s.initial
  | known {p k} : SetterReached s actions p → k ∈ s.writes → SetterReached s actions k
  | step {p k a} : SetterReached s actions p → actions a →
      a.apply p = some k → SetterReached s actions k

theorem setterInvariant (cells : List Cell) (ok : checked Cell.valid cells = true) :
    ∀ s ∈ cells, ∀ actions : SetterAction → Prop,
      (∀ a, actions a → a.preserves s) →
      ∀ k, SetterReached s actions k → s.accepts k = true := by
  intro s member actions safe k path
  have valid := accepted ok s member
  induction path with
  | start => exact (both (both valid).1).2
  | known _ m _ => exact accepted (both valid).2 _ m
  | step _ m run ih => exact safe _ m _ _ ih run

abbrev Proposal := OpenCell × Nat

def complete (p : Proposal) : Cell := p.1.fill p.2 p.2 []

def listed (o : OpenCell) : List OpenCell → Bool
  | [] => false
  | x :: xs => decide (o = x) || listed o xs

theorem listedMember {o : OpenCell} {xs : List OpenCell} (h : listed o xs = true) : o ∈ xs := by
  induction xs with
  | nil => contradiction
  | cons x xs ih =>
    cases eitherTrue h with
    | inl eq =>
      have same : o = x := of_decide_eq_true eq
      subst x
      exact .head _
    | inr rest => exact .tail _ (ih rest)

def proposed (openCells : List OpenCell) (p : Proposal) : Bool :=
  listed p.1 openCells && p.1.payload == 0 && (complete p).valid

theorem proposalInvariant (openCells : List OpenCell) (ps : List Proposal)
    (ok : checked (proposed openCells) ps = true) :
    ∀ p ∈ ps, p.1 ∈ openCells ∧ p.1.payload = 0 ∧
      ∀ actions : SetterAction → Prop, (∀ a, actions a → a.preserves (complete p)) →
      ∀ k, SetterReached (complete p) actions k → (complete p).accepts k = true := by
  intro p member
  have valid := both (accepted ok p member)
  have origin := both valid.1
  refine ⟨listedMember origin.1, Nat.eq_of_beq_eq_true origin.2, ?_⟩
  have singleton : checked Cell.valid [complete p] = true := by
    change ((complete p).valid && true) = true
    rw [valid.2]
    rfl
  exact setterInvariant [complete p] singleton _ (.head _)

end ParityApplication
