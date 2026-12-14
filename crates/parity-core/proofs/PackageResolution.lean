namespace Parity.PackageResolution

variable {Key File Condition Result : Type}

def choose (enabled : Condition → Bool) (fallback : File) :
    List (Condition × File) → File
  | [] => fallback
  | (condition, file) :: tail =>
    if enabled condition then file else choose enabled fallback tail

theorem covered (enabled : Condition → Bool) (fallback : File)
    (branches : List (Condition × File)) (verified : File → Prop)
    (base : verified fallback)
    (casesOk : ∀ entry ∈ branches, verified entry.2) :
    verified (choose enabled fallback branches) := by
  induction branches with
  | nil => exact base
  | cons entry tail ih =>
    cases entry with
    | mk condition file =>
      rw [choose]
      split
      · exact casesOk _ (List.Mem.head _)
      · exact ih (fun e h => casesOk e (List.Mem.tail _ h))

theorem sameEntry (enabled : Condition → Bool) (fallback : File)
    (branches : List (Condition × File)) (left right : File → Result)
    (base : left fallback = right fallback)
    (checks : ∀ entry ∈ branches, left entry.2 = right entry.2) :
    left (choose enabled fallback branches) = right (choose enabled fallback branches) :=
  covered enabled fallback branches (fun file => left file = right file) base checks

theorem enumerated (target : Key → File) (invert : File → Option Key)
    (roundtrip : ∀ key, invert (target key) = some key)
    (files : List File) (key : Key) (existsOnDisk : target key ∈ files) :
    key ∈ files.filterMap invert := by
  induction files with
  | nil => exact nomatch existsOnDisk
  | cons file tail ih =>
    cases existsOnDisk with
    | head =>
      rw [List.filterMap_cons, roundtrip]
      exact List.Mem.head _
    | tail _ h =>
      rw [List.filterMap_cons]
      cases invert file with
      | none => exact ih h
      | some _ => exact List.Mem.tail _ (ih h)

#print axioms covered
#print axioms sameEntry
#print axioms enumerated

end Parity.PackageResolution
