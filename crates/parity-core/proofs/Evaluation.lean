namespace Parity.PropLinks
open DataProps

inductive Logic where
  | andThen
  | orElse
  | nullish

inductive Binary where
  | strictEqual
  | strictNotEqual
  | greaterThan
  | add
  | multiply
  | divide
  | computedGet

structure Deferred where
  name : Nat
  code : Nat
  arity : Nat
  asynchronous : Bool
  method : Bool
  globals : List Nat

structure Template where
  name : Nat
  code : Nat
  arity : Nat
  returns : Bool

mutual
  inductive Expr where
    | literal (token : Nat)
    | read (slot : Nat)
    | get (base : Expr) (key : Key)
    | optionalGet (base : Expr) (key : Key)
    | binary (op : Binary) (left right : Expr)
    | segment (text : Nat)
    | interpolate (before value : Expr) (tail : Nat)
    | method (receiver : Expr) (key : Key) (args : Values)
    | applyValue (callee : Expr) (args : Values)
    | globalBoolean
    | globalMath
    | allocation (info : Deferred) (captures : List Nat)
    | negate (arg : Expr)
    | choose (test yes no : Expr)
    | object (fields : Config)
    | globalUndefined
    | logical (op : Logic) (left right : Expr)
    | array (items : Values)
    | call (slot : Nat) (binding : Option (Nat × Nat)) (args : Values)
    | closure (info : Template) (captures : List Nat) (body : Expr)

  inductive Values where
    | nil
    | cons (head : Expr) (tail : Values)

  inductive Config where
    | empty
    | put (key : Key) (value : Expr) (tail : Config)
    | branch (test : Expr) (yes no tail : Config)
end

abbrev Entries (V : Type) := List (Key × V)
abbrev Step (S V A : Type) := S × Except V A

abbrev Cell (S V : Type) := S → Step S V V

structure Closure (S V : Type) where
  info : Template
  cells : List (Cell S V)
  body : Expr

structure Machine (S V : Type) where
  undef : V
  strictEqual : V → V → Bool
  add : S → V → V → Step S V V
  multiply : S → V → V → Step S V V
  divide : S → V → V → Step S V V
  globalMath : S → Step S V V
  greaterThan : S → V → V → Step S V V
  computedGet : S → V → V → Step S V V
  segment : Nat → V
  toString : S → V → Step S V V
  concat : V → V → V
  globalBoolean : S → Step S V V
  method : S → V → V → List V → Step S V V
  allocation : S → Deferred → List (Cell S V) → S × V
  allocate : S → Closure S V → S × V
  literal : Nat → V
  read : S → Nat → Step S V V
  get : S → V → Key → Step S V V
  truth : V → Bool
  boolean : Bool → V
  object : S → Entries V → Step S V V
  globalUndefined : S → Step S V V
  nullish : V → Bool
  array : S → List V → Step S V V
  call : S → V → List V → Step S V V

variable {S V R A B : Type}

def atIndex {A : Type} : List A → Nat → Option A
  | [], _ => none
  | x :: _, 0 => some x
  | _ :: tail, i+1 => atIndex tail i

def capture (m : Machine S V) : List Nat → List (Cell S V)
  | [] => []
  | i :: rest => (fun s => m.read s i) :: capture m rest

def close (m : Machine S V) (info : Template) (slots : List Nat) (body : Expr) : Closure S V :=
  ⟨info, capture m slots, body⟩

def next (x : Step S V A) (k : S → A → Step S V B) : Step S V B :=
  match x with
  | (s, .error v) => (s, .error v)
  | (s, .ok a) => k s a

def takeRight (m : Machine S V) (v : V) : Logic → Bool
  | .andThen => m.truth v
  | .orElse => !m.truth v
  | .nullish => m.nullish v

def binary (m : Machine S V) (s : S) (a b : V) : Binary → Step S V V
  | .strictEqual => (s, .ok (m.boolean (m.strictEqual a b)))
  | .strictNotEqual => (s, .ok (m.boolean (!m.strictEqual a b)))
  | .add => m.add s a b
  | .multiply => m.multiply s a b
  | .divide => m.divide s a b
  | .greaterThan => m.greaterThan s a b
  | .computedGet => m.computedGet s a b

mutual
  def eval (m : Machine S V) (s : S) : Expr → Step S V V
    | .literal token => (s, .ok (m.literal token))
    | .read slot => m.read s slot
    | .get base k => next (eval m s base) fun t v => m.get t v k
    | .optionalGet base k => next (eval m s base) fun t v =>
      if m.nullish v then (t, .ok m.undef) else m.get t v k
    | .binary op left right => next (eval m s left) fun t a =>
      next (eval m t right) fun u b => binary m u a b op
    | .segment text => (s, .ok (m.segment text))
    | .interpolate before value tail => next (eval m s before) fun t a =>
      next (eval m t value) fun u b => next (m.toString u b) fun w str =>
        (w, .ok (m.concat (m.concat a str) (m.segment tail)))
    | .method receiver k args => next (eval m s receiver) fun t obj =>
      next (m.get t obj k) fun u f => next (evalValues m u args) fun w vs =>
        m.method w obj f vs
    | .applyValue callee args => next (eval m s callee) fun t f =>
      next (evalValues m t args) fun u vs => m.call u f vs
    | .globalMath => m.globalMath s
    | .globalBoolean => m.globalBoolean s
    | .allocation info slots =>
      let (t, v) := m.allocation s info (capture m slots)
      (t, .ok v)
    | .negate arg => next (eval m s arg) fun t v => (t, .ok (m.boolean (!m.truth v)))
    | .choose test yes no => next (eval m s test) fun t v =>
      if m.truth v then eval m t yes else eval m t no
    | .object fields => next (build m s fields) m.object
    | .globalUndefined => m.globalUndefined s
    | .logical op left right => next (eval m s left) fun t v =>
      if takeRight m v op then eval m t right else (t, .ok v)
    | .array items => next (evalValues m s items) m.array
    | .closure info slots body =>
      let (t, v) := m.allocate s (close m info slots body)
      (t, .ok v)
    | .call slot _ args => next (m.read s slot) fun t f =>
      next (evalValues m t args) fun u vs => m.call u f vs

  def evalValues (m : Machine S V) (s : S) : Values → Step S V (List V)
    | .nil => (s, .ok [])
    | .cons head tail => next (eval m s head) fun t v =>
      next (evalValues m t tail) fun u vs => (u, .ok (v :: vs))

  def build (m : Machine S V) (s : S) : Config → Step S V (Entries V)
    | .empty => (s, .ok [])
    | .put k value tail => next (eval m s value) fun t v =>
      next (build m t tail) fun u rest => (u, .ok ((k, v) :: rest))
    | .branch test yes no tail => next (eval m s test) fun t v =>
      next (if m.truth v then build m t yes else build m t no) fun u prefixEntries =>
        next (build m u tail) fun w rest => (w, .ok (prefixEntries ++ rest))
end

def localRead (undef : V) (c : Closure S V) (args : List V) (s : S) (i : Nat) : Step S V V :=
  if i < c.info.arity then (s, .ok ((atIndex args i).getD undef))
  else match atIndex c.cells (i - c.info.arity) with
    | some cell => cell s
    | none => (s, .error undef)

def invokeClosure (m : Machine S V) (c : Closure S V) (s : S) (args : List V) : Step S V V :=
  next (eval {m with read := localRead m.undef c args} s c.body) fun t v =>
    (t, .ok (if c.info.returns then v else m.undef))

end Parity.PropLinks
