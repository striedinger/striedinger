namespace Parity.SearchParam

inductive Input where
  | missing
  | text (units : List UInt16)
  | array (identity : Nat)
  | nullValue

inductive Action where
  | returnValue (v : Input)
  | readZero (identity : Nat)

def before (v : Input) : Action :=
  match v with
  | .array id => .readZero id
  | .text _ => .returnValue v
  | .missing => .returnValue v
  | .nullValue => .returnValue v

def after (v : Input) : Action :=
  match v with
  | .text _ => .returnValue v
  | .array id => .readZero id
  | .nullValue => .returnValue .missing
  | .missing => .returnValue .missing

theorem classify (v : Input) :
    before v = after v ↔ v ≠ .nullValue := by
  cases v with
  | missing => exact ⟨fun _ e => (nomatch e), fun _ => rfl⟩
  | text _ => exact ⟨fun _ e => (nomatch e), fun _ => rfl⟩
  | array _ => exact ⟨fun _ e => (nomatch e), fun _ => rfl⟩
  | nullValue =>
    constructor
    · intro h
      have eq : Action.returnValue .nullValue = .returnValue .missing := h
      cases eq
    · intro h
      exact False.elim (h rfl)

theorem sameContinuation {Outcome : Type} (observe : Action → Outcome) (v : Input)
    (h : v ≠ .nullValue) : observe (before v) = observe (after v) := by
  exact congrArg observe ((classify v).mpr h)

theorem nullWitness :
    before .nullValue = .returnValue .nullValue ∧
    after .nullValue = .returnValue .missing := by
  exact ⟨rfl, rfl⟩

def bucket (values : List (List UInt16)) (id : Nat) : Input :=
  match values with
  | [] => .missing
  | [v] => .text v
  | _ :: _ :: _ => .array id

theorem query {Outcome : Type} (observe : Action → Outcome)
    (values : List (List UInt16)) (id : Nat) :
    observe (before (bucket values id)) = observe (after (bucket values id)) := by
  apply sameContinuation
  cases values with
  | nil => exact fun e => nomatch e
  | cons v tail =>
    cases tail with
    | nil => exact fun e => nomatch e
    | cons w rest => exact fun e => nomatch e

#print axioms query
end Parity.SearchParam
