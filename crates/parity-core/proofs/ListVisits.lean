namespace Parity.ListVisits

abbrev Shape := List Bool

def holes : Shape → Nat
  | [] => 0
  | true :: xs => holes xs
  | false :: xs => (holes xs).succ

def visits : Shape → Nat
  | [] => 0
  | true :: xs => (visits xs).succ
  | false :: xs => visits xs

theorem partition (xs : Shape) : visits xs + holes xs = xs.length := by
  induction xs with
  | nil => rfl
  | cons slot xs ih =>
    cases slot with
    | false => exact congrArg Nat.succ ih
    | true =>
      rw [visits, holes, Nat.succ_add]
      exact congrArg Nat.succ ih

theorem cancel (x y : Nat) : x + y - y = x := by
  induction y with
  | zero => rfl
  | succ y ih => rw [Nat.add_succ, Nat.succ_sub_succ_eq_sub, ih]

theorem present (xs : Shape) : xs.length - holes xs = visits xs := by
  rw [← partition, cancel]

structure Pattern where
  fixed : Nat
  item : Nat
  shape : Shape

def execute (fixed item : Nat) : Shape → Nat
  | [] => fixed
  | true :: xs => execute fixed item xs + item
  | false :: xs => execute fixed item xs

def predicted (p : Pattern) : Nat :=
  p.fixed + (p.shape.length - holes p.shape) * p.item

theorem total (p : Pattern) : predicted p = execute p.fixed p.item p.shape := by
  unfold predicted
  rw [present]
  induction p.shape with
  | nil => rw [visits, Nat.zero_mul, Nat.add_zero, execute]
  | cons slot xs ih =>
    cases slot with
    | false => exact ih
    | true => rw [visits, Nat.succ_mul, ← Nat.add_assoc, ih, execute]

theorem sound (a b : Pattern) :
    predicted a = predicted b ↔
      execute a.fixed a.item a.shape = execute b.fixed b.item b.shape := by
  rw [total a, total b]

#print axioms sound

end Parity.ListVisits
