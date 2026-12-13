namespace Parity.Script

abbrev Units := List Nat
abbrev Key := List Nat

inductive Channel where
  | raw
  | children

structure Site where
  key : Key
  channel : Channel
  replacement : Units

def escapedLT : Units := [92, 117, 48, 48, 51, 99]

def replace (r : Units) : Units → Units
  | [] => []
  | x :: xs => if x == 60 then r ++ replace r xs else x :: replace r xs

def clean : Units → Bool
  | [] => true
  | x :: xs => if x == 60 then false else clean xs

theorem eliminates (xs : Units) : clean (replace escapedLT xs) = true := by
  induction xs with
  | nil => rfl
  | cons x xs ih =>
    rw [replace]
    cases h : x == 60 with
    | false =>
      change clean (x :: replace escapedLT xs) = true
      rw [clean, h]
      exact ih
    | true => exact ih

inductive Outcome (E : Type) where
  | text (value : Units)
  | stopped (effect : E)

variable {E : Type}

def render (site : Site) (rewrite : Units → Units) (serialize : Key → Outcome E) : Outcome E :=
  match serialize site.key with
  | .stopped e => .stopped e
  | .text s =>
    let body := replace site.replacement s
    match site.channel with
    | .raw => .text body
    | .children => .text (rewrite body)

def Agreement (left right : Site) : Prop :=
  ∀ {A : Type} (rewrite : Units → Units), (∀ s, clean s = true → rewrite s = s) →
    ∀ serialize : Key → Outcome A, render left rewrite serialize = render right rewrite serialize

theorem verify (a b : Site) (key : a.key = b.key)
    (ha : a.replacement = escapedLT) (hb : b.replacement = escapedLT) : Agreement a b := by
  intro A rewrite preserves serialize
  unfold render
  rw [key, ha, hb]
  cases serialize b.key with
  | stopped => rfl
  | text s =>
    have h := congrArg (Outcome.text (E := A)) (preserves _ (eliminates s))
    cases a.channel <;> cases b.channel <;> first | rfl | exact h | exact h.symm

#print axioms eliminates
#print axioms verify

end Parity.Script
