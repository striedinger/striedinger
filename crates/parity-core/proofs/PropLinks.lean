namespace Parity.PropLinks
open DataProps

abbrev Key := Nat
variable {V R : Type}

def literal (keys : List Key) (own : Key → V) (lookup : V → Option V)
    (inherited : Key → Option V) : Props Key V :=
  ⟨fun k => if keys.contains k then lookup (own k) else inherited k,
   keys.map fun k => (k, own k)⟩

def valid : List Key → Bool
  | [] => true
  | k :: ks => decide (5 ≤ k) && !ks.contains k && valid ks

theorem absent (keys : List Key) (ok : valid keys = true) : keys.contains 0 = false := by
  induction keys with
  | nil => rfl
  | cons k ks ih =>
    cases k with
    | zero => contradiction
    | succ k =>
      change ((_ && _) && valid ks) = true at ok
      cases h : (decide (5 ≤ k.succ) && !ks.contains k.succ) <;> rw [h] at ok
      · contradiction
      · exact ih ok

def passThrough (keys : List Key) (config : Props Key V) : Option (Props Key V) :=
  if keys.contains 0 then none else some config

def pattern (fields : List Key) (fallback : Key → Option V) : List (Binding Key V) :=
  fields.map fun k => ⟨k, fallback k⟩

def Agreement (left right fields : List Key) (collect : Bool) : Prop :=
  ∀ {V R : Type} (own : Key → V) (lookup : V → Option V)
    (inherited fallback : Key → Option V)
    (body : List (Option V) → Option (List (Key × V)) → R),
    let a := literal left own lookup inherited
    let b := literal right own lookup inherited
    let bs := pattern fields fallback
    passThrough left a = some a ∧ passThrough right b = some a ∧
      observe true a bs collect body = observe false b bs collect body

theorem verify (left right fields : List Key) (collect : Bool)
    (same : left = right) (ok : valid left = true) : Agreement left right fields collect := by
  cases same
  intro V R own lookup inherited fallback body
  have plain (p : Props Key V) : passThrough left p = some p := by
    unfold passThrough
    rw [absent left ok]
    rfl
  exact ⟨plain _, plain _, relocation _ _ _ _⟩

#print axioms verify

inductive Shape where
  | fields (keys : List Key)
  | append (left right : Shape)
  | branch (index : Nat) (yes no : Shape)

def select (choice : Nat → Bool) : Shape → List Key
  | .fields keys => keys
  | .append left right => select choice left ++ select choice right
  | .branch i yes no => if choice i then select choice yes else select choice no

def every : Shape → (List Key → Bool) → Bool
  | .fields keys, check => check keys
  | .append left right, check =>
    every left fun xs => every right fun ys => check (xs ++ ys)
  | .branch _ yes no, check => every yes check && every no check

theorem selected (choice : Nat → Bool) (s : Shape) (check : List Key → Bool)
    (ok : every s check = true) : check (select choice s) = true := by
  induction s generalizing check with
  | fields => exact ok
  | append left right ihl ihr =>
    exact ihr _ (ihl (fun xs => every right fun ys => check (xs ++ ys)) ok)
  | branch i yes no ihy ihn =>
    change (every yes check && every no check) = true at ok
    cases hy : every yes check <;> rw [hy] at ok
    · contradiction
    unfold select
    cases choice i
    · exact ihn check ok
    · exact ihy check hy

def AllBranches (left right : Shape) (fields : List Key) (collect : Bool) : Prop :=
  ∀ choice, Agreement (select choice left) (select choice right) fields collect

theorem verifyBranches (left right : Shape) (fields : List Key) (collect : Bool)
    (same : left = right) (ok : every left valid = true) :
    AllBranches left right fields collect := by
  cases same
  intro choice
  exact verify _ _ _ _ rfl (selected choice left valid ok)

#print axioms verifyBranches
end Parity.PropLinks
