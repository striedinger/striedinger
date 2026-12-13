namespace Parity.UnicodeScan

inductive Cell (α : Type) where
  | symbol (value : α)
  | lone
  | pair

variable {α β : Type}

def codeUnits : List (Cell α) → List (Cell α)
  | [] => []
  | .symbol a :: xs => .symbol a :: codeUnits xs
  | .lone :: xs => .lone :: codeUnits xs
  | .pair :: xs => .lone :: .lone :: codeUnits xs

def visible : List (Cell α) → List α × Bool
  | [] => ([], true)
  | .symbol a :: xs => (a :: (visible xs).1, (visible xs).2)
  | .lone :: _ => ([], false)
  | .pair :: _ => ([], false)

def first : Option β → Option β → Option β
  | some result, _ => some result
  | none, rest => rest

def search (attempt : Nat → α → List α × Bool → Option β) (start : Nat) :
    List (Cell α) → Option β
  | [] => none
  | .symbol a :: xs =>
      first (attempt start a (visible xs)) (search attempt (start + 1) xs)
  | .lone :: xs => search attempt (start + 1) xs
  | .pair :: xs => search attempt (start + 2) xs

theorem sameVisible (xs : List (Cell α)) : visible (codeUnits xs) = visible xs := by
  induction xs with
  | nil => rfl
  | cons x xs ih =>
    cases x with
    | symbol a =>
      change (a :: (visible (codeUnits xs)).1, (visible (codeUnits xs)).2) =
        (a :: (visible xs).1, (visible xs).2)
      rw [ih]
    | lone => rfl
    | pair => rfl

theorem sameFirstMatch (attempt : Nat → α → List α × Bool → Option β)
    (xs : List (Cell α)) (start : Nat) :
    search attempt start (codeUnits xs) = search attempt start xs := by
  induction xs generalizing start with
  | nil => rfl
  | cons x xs ih =>
    cases x with
    | symbol a =>
      change first (attempt start a (visible (codeUnits xs)))
          (search attempt (start + 1) (codeUnits xs)) =
        first (attempt start a (visible xs)) (search attempt (start + 1) xs)
      rw [sameVisible, ih]
    | lone => exact ih (start + 1)
    | pair => exact ih (start + 2)

#print axioms sameFirstMatch

end Parity.UnicodeScan
