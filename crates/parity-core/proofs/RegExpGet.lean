namespace Parity.RegExpGet

inductive Key where
  | test | exec | matchSymbol | replaceSymbol | searchSymbol | splitSymbol

inductive Operation where
  | test | exec | matchText | matchAll | replace | replaceAll | search | split

def firstRead : Operation → Key
  | .test => .test
  | .exec => .exec
  | .matchText => .matchSymbol
  | .matchAll => .matchSymbol
  | .replace => .replaceSymbol
  | .replaceAll => .matchSymbol
  | .search => .searchSymbol
  | .split => .splitSymbol

inductive Completion where
  | normal
  | abrupt
  | token (unicode : Bool)

def bind (c : Completion) (next : Unit → Completion) : Completion :=
  match c with
  | .normal => next ()
  | .abrupt => .abrupt
  | .token u => .token u

def choose (u : Bool) : Bool → Completion
  | true => .token u
  | false => .normal

def order (op : Operation) (read : Completion)
    (arguments body : Unit → Completion) : Completion :=
  match op with
  | .test | .exec => bind read (fun _ => bind (arguments ()) body)
  | .matchText | .matchAll | .replace | .replaceAll | .search | .split =>
    bind (arguments ()) (fun _ => bind read body)

def invoke (installed : Key → Bool) (op : Operation) (u : Bool)
    (arguments body : Unit → Completion) : Completion :=
  order op (choose u (installed (firstRead op))) arguments body

theorem beforeArgs (installed : Key → Bool) (u : Bool) (args body : Unit → Completion)
    (h : installed .test = true) :
    invoke installed .test u args body = .token u := by
  unfold invoke
  rw [show installed (firstRead .test) = true from h]
  rfl

theorem symbolAfterArgs (installed : Key → Bool) (u : Bool) (body : Unit → Completion) :
    invoke installed .replace u (fun _ => .abrupt) body = .abrupt := rfl

theorem reached (installed : Key → Bool) (op : Operation) (u : Bool) (body : Unit → Completion)
    (h : installed (firstRead op) = true) :
    invoke installed op u (fun _ => .normal) body = .token u := by
  unfold invoke
  rw [h]
  cases op <;> rfl

theorem distinguished (installed : Key → Bool) (op : Operation) (a b : Unit → Completion)
    (h : installed (firstRead op) = true) :
    invoke installed op false (fun _ => .normal) a ≠
    invoke installed op true (fun _ => .normal) b := by
  rw [reached installed op false a h, reached installed op true b h]
  intro eq
  cases eq

#print axioms beforeArgs
#print axioms symbolAfterArgs
#print axioms reached
#print axioms distinguished
end Parity.RegExpGet
