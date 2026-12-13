namespace Parity.UnicodeMatches

inductive Step (α : Type) where
  | attempt (result : Option (Nat × α))
  | lone
  | pair

variable {α : Type}

def expand : List (Step α) → List (Step α)
  | [] => []
  | .attempt result :: xs => .attempt result :: expand xs
  | .lone :: xs => .lone :: expand xs
  | .pair :: xs => .lone :: .lone :: expand xs

def scan (offset resume : Nat) : List (Step α) → List (Nat × Nat × α)
  | [] => []
  | .attempt (some (extra, payload)) :: xs =>
      if offset < resume then scan (offset + 1) resume xs
      else
        let stop := offset + 1 + extra
        (offset, stop, payload) :: scan (offset + 1) stop xs
  | .attempt none :: xs => scan (offset + 1) resume xs
  | .lone :: xs => scan (offset + 1) resume xs
  | .pair :: xs => scan (offset + 2) resume xs

theorem sameMatches (xs : List (Step α)) (offset resume : Nat) :
    scan offset resume (expand xs) = scan offset resume xs := by
  induction xs generalizing offset resume with
  | nil => rfl
  | cons x xs ih =>
    cases x with
    | lone => exact ih (offset + 1) resume
    | pair => exact ih (offset + 2) resume
    | attempt result =>
      cases result with
      | none => exact ih (offset + 1) resume
      | some value =>
        cases value with
        | mk extra payload =>
          rw [expand, scan, scan]
          split
          · exact ih _ _
          · exact congrArg (List.cons _) (ih _ _)

#print axioms sameMatches

end Parity.UnicodeMatches
