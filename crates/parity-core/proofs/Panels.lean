namespace Parity.Panels

inductive Handler where
  | unknown
  | retain
  | guarded (setup cleanup branchOn : Bool) (extra : Option Bool)

structure Model where
  initial : Bool
  selects : List Bool
  switches : Bool
  handler : Handler

def early : Handler → Bool → Bool → Option Bool
  | .unknown, _, _ => none
  | .retain, _, _ => some false
  | .guarded setup cleanup branchOn extra, left, equal =>
      some (((if left then cleanup else setup) == branchOn) || (extra == some equal))

abbrev Row := Bool × Bool
abbrev Table := Option Bool × Option Bool
abbrev Machine := Bool × List Row × Table × Table

def compile (m : Model) : Machine :=
  let row (hit : Bool) : Row := if m.switches then (hit, hit) else (false, true)
  let table (left : Bool) : Table := (early m.handler left false, early m.handler left true)
  (m.initial, m.selects.map row, table false, table true)

def step : List Row → Bool → Nat → Bool
  | [], present, _ => present
  | (off, on) :: _, present, 0 => if present then on else off
  | _ :: rows, present, i + 1 => step rows present i

def walk (rows : List Row) (present : Bool) : List Nat → List Bool
  | [] => [present]
  | i :: rest => present :: walk rows (step rows present i) rest

def fulfill (active removed : Table) (equal : Bool) : List Bool → Option Bool
  | [] => none
  | false :: rest => fulfill active removed equal rest
  | true :: rest =>
      let answer := if rest.contains false then removed else active
      if equal then answer.2 else answer.1

def observe (m : Machine) (events : List Nat) (equal : Bool) : List Bool × Option Bool :=
  let history := walk m.2.1 m.1 events
  (history, fulfill m.2.2.1 m.2.2.2 equal history)

theorem traces (a b : Model) (tables : compile a = compile b)
    (events : List Nat) (equal : Bool) :
    observe (compile a) events equal = observe (compile b) events equal :=
  congrArg (fun m => observe m events equal) tables

#print axioms traces

end Parity.Panels
