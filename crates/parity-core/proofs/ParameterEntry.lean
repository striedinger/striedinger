namespace Parity.ParameterEntry

variable {α : Type}

inductive Formal (α : Type) where
  | identifier (fallback : Option α)
  | initializer
  | pattern

inductive Step (α : Type) where
  | bound (value : Option α)
  | external

def advance : Formal α → Option α → Step α
  | .identifier fallback, none => .bound fallback
  | .identifier _, some value => .bound (some value)
  | .initializer, none => .external
  | .initializer, some value => .bound (some value)
  | .pattern, _ => .external

abbrev Arguments (α : Type) := List (Option α)

def remaining (rest : Bool) (args : Arguments α) : Option (Arguments α) :=
  if rest then some args else none

def run {β : Type} (rest : Bool) (external : β) :
    List (Formal α) → Arguments α → (Arguments α → Option (Arguments α) → β) → β
  | [], args, body => body [] (remaining rest args)
  | f :: fs, args, body =>
    match advance f (args.headD none) with
    | .external => external
    | .bound value => run rest external fs args.tail (fun vs rs => body (value :: vs) rs)

def values : List (Option α) → Arguments α → Arguments α
  | [], _ => []
  | d :: ds, [] => d :: values ds []
  | d :: ds, a :: args => (a.orElse (fun _ => d)) :: values ds args

theorem reachesBody {β : Type} (ds : List (Option α)) (args : Arguments α)
    (rest : Bool) (external : β) (body : Arguments α → Option (Arguments α) → β) :
    run rest external (ds.map Formal.identifier) args body =
      body (values ds args) (remaining rest (args.drop ds.length)) := by
  induction ds generalizing args body with
  | nil => rfl
  | cons d ds ih =>
    cases args with
    | nil =>
      have h := ih [] (fun vs rs => body (d :: vs) rs)
      rw [List.drop_nil] at h
      exact h
    | cons a args =>
      cases a with
      | none => exact ih args (fun vs rs => body (d :: vs) rs)
      | some v => exact ih args (fun vs rs => body (some v :: vs) rs)

theorem guardReached (ds : List (Option α)) (args : Arguments α) (rest : Bool) :
    run rest false (ds.map Formal.identifier) args (fun _ _ => true) = true := by
  rw [reachesBody]

theorem externalBeforeEntry (rest : Bool) :
    run (α := α) rest false [.initializer] [none] (fun _ _ => true) = false := by
  rfl

theorem suppliedBypassesInitializer (rest : Bool) (value : α) :
    run rest false [.initializer] [some value] (fun _ _ => true) = true := by
  rfl

#print axioms reachesBody
#print axioms guardReached
#print axioms externalBeforeEntry
#print axioms suppliedBypassesInitializer
end Parity.ParameterEntry
