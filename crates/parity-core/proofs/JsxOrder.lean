namespace Parity.NumericOrder

inductive Position where
  | unordered | below | atLow | between | atHigh | above

inductive Bound where
  | low | high

inductive Operator where
  | lt | le | gt | ge

def relative : Position → Bound → Option Ordering
  | .unordered, _ => none
  | .below, _ | .atLow, .high | .between, .high => some .lt
  | .atLow, .low | .atHigh, .high => some .eq
  | .between, .low | .atHigh, .low | .above, _ => some .gt

def lessThan (position : Position) (bound : Bound) (constantLeft : Bool) : Option Bool :=
  match relative position bound with
  | none => none
  | some .eq => some false
  | some .lt => some (!constantLeft)
  | some .gt => some constantLeft

def decision (position : Position) (bound : Bound) (op : Operator) (constantLeft : Bool) : Bool :=
  let forward := lessThan position bound constantLeft
  let backward := lessThan position bound (!constantLeft)
  match op with
  | .lt => forward.getD false
  | .gt => backward.getD false
  | .le => !(backward.getD true)
  | .ge => !(forward.getD true)

def rank : Position → Nat
  | .unordered => 0
  | .below => 1
  | .atLow => 2
  | .between => 3
  | .atHigh => 4
  | .above => 5

def encoded (position : Position) (bound : Bound) (op : Operator) (constantLeft : Bool) : Bool :=
  let p := rank position
  let k := match bound with | .low => 2 | .high => 4
  let x := if constantLeft then k else p
  let y := if constantLeft then p else k
  (p != 0) && match op with
    | .lt => decide (x < y)
    | .le => decide (x ≤ y)
    | .gt => decide (x > y)
    | .ge => decide (x ≥ y)

theorem partitionCorrect (position : Position) (bound : Bound) (op : Operator) (constantLeft : Bool) :
    decision position bound op constantLeft = encoded position bound op constantLeft := by
  cases position <;> cases bound <;> cases op <;> cases constantLeft <;> rfl

#print axioms partitionCorrect

end Parity.NumericOrder
