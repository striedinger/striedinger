namespace Parity.DataProps

variable {Key Value Result : Type}

structure Props (Key Value : Type) where
  read : Key → Option Value
  enumerable : List (Key × Value)

structure Binding (Key Value : Type) where
  key : Key
  fallback : Option Value

structure Cell (Value : Type) where
  writable : Bool
  contents : Value

def bindFields (writable : Bool) (props : Props Key Value) :
    List (Binding Key Value) → List (Cell (Option Value))
  | [] => []
  | b :: bs =>
    let value := match props.read b.key with
      | some v => some v
      | none => b.fallback
    ⟨writable, value⟩ :: bindFields writable props bs

def rest [DecidableEq Key] (props : Props Key Value)
    (bs : List (Binding Key Value)) (collect : Bool) :=
  if collect then some (props.enumerable.filter fun p => !((bs.map Binding.key).contains p.1))
  else none

def observe [DecidableEq Key] (writable : Bool) (props : Props Key Value)
    (bs : List (Binding Key Value)) (collect : Bool)
    (body : List (Option Value) → Option (List (Key × Value)) → Result) :=
  let fields := bindFields writable props bs
  let remainder : Cell (Option (List (Key × Value))) := ⟨writable, rest props bs collect⟩
  body (fields.map Cell.contents) remainder.contents

theorem reads (props : Props Key Value) (bs : List (Binding Key Value)) :
    (bindFields true props bs).map Cell.contents =
    (bindFields false props bs).map Cell.contents := by
  induction bs with
  | nil => rfl
  | cons b bs ih =>
    simp only [bindFields, List.map_cons]
    rw [ih]

theorem relocation [DecidableEq Key] (props : Props Key Value)
    (bs : List (Binding Key Value)) (collect : Bool)
    (body : List (Option Value) → Option (List (Key × Value)) → Result) :
    observe true props bs collect body =
    observe false props bs collect body := by
  unfold observe
  dsimp only
  rw [reads]

#print axioms relocation

end Parity.DataProps
