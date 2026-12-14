namespace Parity.Dispatch

inductive Operation where
  | exec | test | matchText | search | replace | replaceAll
  | split | matchAll | next | splitZero | caught | dead
  deriving DecidableEq

structure Pattern where
  global : Bool
  unicode : Bool
  sticky : Bool

inductive Result where
  | normal
  | typeError
  | escaped (index : Bool)
  deriving DecidableEq

inductive FirstStep where
  | done
  | reject
  | invoke (receiver : Pattern)
  | iterator (clone : Pattern)

def enter (op : Operation) (p : Pattern) : FirstStep :=
  match op with
  | .dead => .done
  | .matchAll | .next =>
    if p.global then .iterator ⟨true, p.unicode, p.sticky⟩ else .reject
  | .replaceAll => if p.global then .invoke p else .reject
  | .split | .splitZero =>
    let splitter := { p with sticky := true }
    if op == .splitZero then .done else .invoke splitter
  | .exec | .test | .matchText | .search | .replace | .caught => .invoke p

def resume (consume : Bool) (step : FirstStep) : FirstStep :=
  match step with
  | .iterator clone => if consume then .invoke clone else step
  | .done | .reject | .invoke _ => step

def finish (handle : Bool) (step : FirstStep) : Result :=
  match step with
  | .done | .iterator _ => .normal
  | .reject => .typeError
  | .invoke p => if handle then .normal else .escaped p.unicode

def observe (op : Operation) (p : Pattern) : Result :=
  finish (op == .caught) (resume (op == .next) (enter op p))

def exposes (op : Operation) (global : Bool) : Bool :=
  match op with
  | .matchAll | .splitZero | .caught | .dead => false
  | .replaceAll | .next => global
  | .exec | .test | .matchText | .search | .replace | .split => true

theorem escapedExactly (op : Operation) (g u y : Bool) :
    observe op ⟨g,u,y⟩ = .escaped u ↔ exposes op g = true := by
  cases op <;> cases g <;> decide +revert

theorem distinguished (op : Operation) (g y : Bool) :
    observe op ⟨g,false,y⟩ ≠ observe op ⟨g,true,y⟩ ↔ exposes op g = true := by
  cases op <;> cases g <;> decide +revert

#print axioms escapedExactly
#print axioms distinguished

end Parity.Dispatch
