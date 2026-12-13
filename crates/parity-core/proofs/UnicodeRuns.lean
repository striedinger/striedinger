namespace Parity.UnicodeRuns

inductive Code where
  | high
  | low
  | bmp (accepted : Bool)

def accepts : Code → Bool
  | .bmp allowed => allowed
  | .high => true
  | .low => true

def beginRun (start : Option Nat) (offset : Nat) : Option Nat :=
  some (start.getD offset)

def closeRun (start : Option Nat) (offset : Nat)
    (rest : List (Nat × Nat)) : List (Nat × Nat) :=
  match start with
  | none => rest
  | some first => (first, offset) :: rest

def units (offset : Nat) (start : Option Nat) : List Code → List (Nat × Nat)
  | [] => closeRun start offset []
  | c :: xs =>
      match accepts c with
      | true => units (offset + 1) (beginRun start offset) xs
      | false => closeRun start offset (units (offset + 1) none xs)

def points (offset : Nat) (start : Option Nat) : List Code → List (Nat × Nat)
  | [] => closeRun start offset []
  | [.high] => closeRun (beginRun start offset) (offset + 1) []
  | .high :: .low :: rest => points (offset + 2) (beginRun start offset) rest
  | .high :: .high :: rest => points (offset + 1) (beginRun start offset) (.high :: rest)
  | .high :: .bmp b :: rest => points (offset + 1) (beginRun start offset) (.bmp b :: rest)
  | .low :: xs => points (offset + 1) (beginRun start offset) xs
  | .bmp true :: xs => points (offset + 1) (beginRun start offset) xs
  | .bmp false :: xs => closeRun start offset (points (offset + 1) none xs)

theorem sameRuns (xs : List Code) (offset : Nat) (start : Option Nat) :
    units offset start xs = points offset start xs := by
  induction xs generalizing offset start with
  | nil => rfl
  | cons c xs ih =>
    cases c with
    | bmp accepted =>
      cases accepted with
      | true => exact ih (offset + 1) (beginRun start offset)
      | false => exact congrArg (closeRun start offset) (ih (offset + 1) none)
    | low => exact ih (offset + 1) (beginRun start offset)
    | high =>
      cases xs with
      | nil => rfl
      | cons next rest =>
        cases next <;> exact ih (offset + 1) (beginRun start offset)

#print axioms sameRuns

end Parity.UnicodeRuns
