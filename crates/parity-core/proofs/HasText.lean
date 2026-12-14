namespace Parity.HasText

abbrev Input := Option (List (Fin 65536))

def byLength : Input → Bool
  | none => false
  | some units => decide (units.length > 0)

def byEquality : Input → Bool
  | none => false
  | some units => decide (units ≠ [])

theorem equivalent (value : Input) : byLength value = byEquality value := by
  cases value with
  | none => rfl
  | some units => cases units <;> rfl

#print axioms equivalent

end Parity.HasText
