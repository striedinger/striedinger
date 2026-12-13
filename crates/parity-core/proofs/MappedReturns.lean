namespace Parity.Hosts

structure Mapped where
  rootRole : Nat
  keys : List Nat
  itemRoles : List Nat

def invoke (m : Mapped) : Nat × List (Nat × List Nat) :=
  (m.rootRole, m.keys.map fun key => (key, m.itemRoles))

def matchesRole (m : Mapped) (query : Nat) : Nat :=
  let result := invoke m
  let roles := result.1 :: result.2.flatMap Prod.snd
  (roles.filter fun role => role == query).length

def Witness (a b : Mapped) (query x y : Nat) : Prop :=
  matchesRole a query = x ∧ matchesRole b query = y ∧ x ≠ y

end Parity.Hosts
