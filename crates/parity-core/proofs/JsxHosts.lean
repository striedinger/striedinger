namespace Parity.Hosts

abbrev Field := Nat × Option Nat

structure Call where
  tag : Nat
  fields : Option (List Field)

inductive Role where
  | absent
  | text (symbol : Nat)
  | unknown

def roleKey : Nat := 0x01726f6c65

def lookup : List Field → Role
  | [] => .absent
  | (key, value) :: rest =>
    if key == roleKey then
      match value with
      | some n => .text n
      | none => .unknown
    else lookup rest

def role (call : Call) : Role :=
  match call.fields with
  | none => .unknown
  | some fields => lookup fields

inductive Value where
  | text (symbol : Nat)
  | other (id : Nat)

def realize (r : Role) (missing : Option Value) : Option Value :=
  match r with
  | .absent => none
  | .text n => some (.text n)
  | .unknown => missing

def observe (c : Call) (missing : Option Value) :=
  (c.tag, realize (role c) missing)

def rolesDiffer (a b : Role) : Bool :=
  match a with
  | .absent => match b with
    | .absent => false
    | .text _ => true
    | .unknown => false
  | .text x => match b with
    | .absent => true
    | .text y => !(x == y)
    | .unknown => false
  | .unknown => false

theorem reflexive (n : Nat) : (n == n) = true := by
  induction n with
  | zero => rfl
  | succ _ ih => exact ih

theorem differentRoles (a b : Role) (ok : rolesDiffer a b = true)
    (x y : Option Value) : realize a x ≠ realize b y := by
  intro eq
  cases a <;> cases b <;> first | cases ok | skip
  all_goals cases eq
  rename_i n
  change (!(n == n)) = true at ok
  have impossible : false = true := (congrArg Bool.not (reflexive n)).symm.trans ok
  cases impossible

structure Site where
  left : Call
  right : Call

def test (s : Site) :=
  !(s.left.tag == s.right.tag) || rolesDiffer (role s.left) (role s.right)

def Separated (s : Site) :=
  ∀ x y, observe s.left x ≠ observe s.right y

theorem separate (s : Site) (ok : test s = true) : Separated s := by
  intro x y eq
  have tags : s.left.tag = s.right.tag := congrArg Prod.fst eq
  have roles := congrArg Prod.snd eq
  have same : (s.left.tag == s.right.tag) = true := tags ▸ reflexive _
  have reduced := congrArg (fun b : Bool => (!b || rolesDiffer (role s.left) (role s.right))) same
  exact differentRoles _ _ (reduced.symm.trans ok) x y roles

def Every (sites : List Site) := ∀ s ∈ sites, Separated s

def check : List Site → Bool
  | [] => true
  | head :: tail => test head && check tail

theorem split (a b : Bool) (h : (a && b) = true) : a = true ∧ b = true := by
  cases a <;> cases b <;> first | cases h | skip
  exact ⟨rfl, rfl⟩

theorem verify (sites : List Site) (ok : check sites = true) : Every sites := by
  induction sites with
  | nil =>
    intro s member
    cases member
  | cons head tail ih =>
    have both := split (test head) (check tail) ok
    intro s member
    cases member with
    | head => exact separate head both.left
    | tail _ member => exact ih both.right s member

end Parity.Hosts

#print axioms Parity.Hosts.verify
