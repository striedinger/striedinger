namespace Parity.ClosedBinding

variable {Key Value Result : Type} [DecidableEq Key]

abbrev Entries (K V : Type) := List (K × Option V)
abbrev Pattern (K V : Type) := List (K × Option V)

structure Cell (V : Type) where
  writable : Bool
  contents : Option V

def own (k : Key) : Entries Key Value → Option (Option Value)
  | [] => none
  | (name, v) :: xs => if k = name then some v else own k xs

def covers (entries : Entries Key Value) (fields : Pattern Key Value) :=
  ∀ field ∈ fields, field.1 ∈ entries.map Prod.fst

theorem present (k : Key) (entries : Entries Key Value)
    (member : k ∈ entries.map Prod.fst) : ∃ v, own k entries = some v := by
  induction entries with
  | nil => exact nomatch member
  | cons pair xs ih =>
    cases pair with
    | mk name value =>
      rw [own]
      by_cases same : k = name
      · exact ⟨value, ite_eq_left same⟩
      · rw [ite_eq_right same]
        cases member with
        | head => exact False.elim (same rfl)
        | tail _ h => exact ih h

def bind (writable : Bool) (miss : Key → Result) (entries : Entries Key Value) :
    Pattern Key Value → (List (Cell Value) → Result) → Result
  | [], next => next []
  | (k, fallback) :: fields, next =>
    match own k entries with
    | none => miss k
    | some v =>
      let value := match v with
        | none => fallback
        | some x => some x
      bind writable miss entries fields fun cells => next (⟨writable, value⟩ :: cells)

theorem project (entries : Entries Key Value) (fields : Pattern Key Value)
    (ok : covers entries fields) (left right : Key → Result)
    (body : List (Option Value) → Result) :
    bind true left entries fields (fun cells => body (cells.map Cell.contents)) =
    bind false right entries fields (fun cells => body (cells.map Cell.contents)) := by
  induction fields generalizing body with
  | nil => rfl
  | cons pair fields ih =>
    cases pair with
    | mk k fallback =>
      obtain ⟨v, found⟩ := present k entries (ok _ (List.Mem.head _))
      have tail : covers entries fields := fun f h => ok f (List.Mem.tail _ h)
      rw [bind, bind, found]
      clear found
      exact ih tail (fun vs => body ((match v with
        | none => fallback
        | some x => some x) :: vs))

def invoke (writable : Bool) (miss : Key → Result)
    (fields : Pattern Key Value) (rest : Bool)
    (body : List (Option Value) → Option (Entries Key Value) → Result) :
    Result ⊕ Entries Key Value → Result
  | .inl stop => stop
  | .inr entries =>
    let extra := if rest then some (entries.filter fun p => !(fields.map Prod.fst).contains p.1)
      else none
    bind writable miss entries fields fun cells => body (cells.map Cell.contents) extra

theorem relocation (fields : Pattern Key Value) (rest : Bool)
    (evaluation : Result ⊕ Entries Key Value)
    (ok : ∀ e, evaluation = .inr e → covers e fields)
    (left right : Key → Result)
    (body : List (Option Value) → Option (Entries Key Value) → Result) :
    invoke true left fields rest body evaluation = invoke false right fields rest body evaluation := by
  cases evaluation with
  | inl => rfl
  | inr e =>
    unfold invoke
    exact project e fields (ok e rfl) left right (fun values => body values _)

#print axioms present
#print axioms project
#print axioms relocation

inductive Producer (K V R : Type) where
  | stop (result : R)
  | record (entries : Entries K V)
  | branch (taken : Bool) (yes no : Producer K V R)

def evaluate : Producer Key Value Result → Result ⊕ Entries Key Value
  | .stop result => .inl result
  | .record entries => .inr entries
  | .branch taken yes no => if taken then evaluate yes else evaluate no

def guarantees (keys : List Key) : Producer Key Value Result → Prop
  | .stop _ => True
  | .record entries => ∀ k ∈ keys, k ∈ entries.map Prod.fst
  | .branch _ yes no => guarantees keys yes ∧ guarantees keys no

theorem compose (fields : Pattern Key Value) (rest : Bool)
    (producer : Producer Key Value Result) (keys : List Key)
    (summary : guarantees keys producer)
    (required : ∀ field ∈ fields, field.1 ∈ keys)
    (left right : Key → Result)
    (body : List (Option Value) → Option (Entries Key Value) → Result) :
    invoke true left fields rest body (evaluate producer) =
    invoke false right fields rest body (evaluate producer) := by
  induction producer with
  | stop => rfl
  | record entries =>
    have ok : covers entries fields := fun f mem => summary _ (required f mem)
    change invoke true left fields rest body (.inr entries) = invoke false right fields rest body (.inr entries)
    unfold invoke
    exact project entries fields ok left right (fun values => body values _)
  | branch taken yes no ihYes ihNo =>
    change guarantees keys yes ∧ guarantees keys no at summary
    cases taken with
    | true => exact ihYes summary.1
    | false => exact ihNo summary.2

#print axioms compose

end Parity.ClosedBinding
