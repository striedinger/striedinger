namespace Parity.PropLinks

structure IteratorOps (S V : Type) where
  readElision : Bool
  openIterator : S → V → Step S V (V × V)
  callNext : S → V → V → Step S V V
  isObject : V → Bool
  done : S → V → Step S V V
  value : S → V → Step S V V
  getReturn : S → V → Step S V (Option V)
  callReturn : S → V → V → Step S V V
  typeError : S → S × V

namespace IteratorOps
variable {S V I : Type}

def requireObject (ops : IteratorOps S V) (s : S) (v : V) : Step S V V :=
  if ops.isObject v then (s, .ok v) else
    let (t, err) := ops.typeError s
    (t, .error err)

def closeIterator (ops : IteratorOps S V) (s : S) (iterator : V) : Step S V (List V) :=
  next (ops.getReturn s iterator) fun t method =>
    match method with
    | none => (t, .ok [])
    | some f =>
      next (ops.callReturn t iterator f) fun u result =>
        next (ops.requireObject u result) fun w _ => (w, .ok [])

def step (ops : IteratorOps S V) (m : Machine S V) (s : S)
    (active : Option (V × V)) (readValue : Bool) : Step S V (Option (V × V) × V) :=
  match active with
  | none => (s, .ok (none, m.undef))
  | some (iterator, method) =>
    next (ops.callNext s iterator method) fun t result =>
      next (ops.requireObject t result) fun u obj =>
        next (ops.done u obj) fun w d =>
          if m.truth d then (w, .ok (none, m.undef))
          else if readValue then
            next (ops.value w obj) fun z v => (z, .ok (active, v))
          else (w, .ok (active, m.undef))

def consume (ops : IteratorOps S V) (m : Machine S V) (write : S → I → V → S)
    (s : S) (active : Option (V × V)) : List (Option I) → Step S V (List V)
  | [] => match active with
    | none => (s, .ok [])
    | some (iterator, _) => ops.closeIterator s iterator
  | slot :: tail =>
    next (ops.step m s active (slot.isSome || ops.readElision)) fun t (record, v) =>
      match slot with
      | none => consume ops m write t record tail
      | some i =>
        next (consume ops m write (write t i v) record tail) fun u vs => (u, .ok (v :: vs))

def bindPattern (ops : IteratorOps S V) (m : Machine S V) (write : S → I → V → S)
    (s : S) (v : V) (slots : List (Option I)) : Step S V (List V) :=
  next (ops.openIterator s v) fun t record => ops.consume m write t (some record) slots

end IteratorOps
end Parity.PropLinks
