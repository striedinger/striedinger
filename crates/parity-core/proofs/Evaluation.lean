namespace Parity.PropLinks
open DataProps

inductive Logic where
  | andThen
  | orElse
  | nullish

mutual
  inductive Expr where
    | literal (token : Nat)
    | read (slot : Nat)
    | get (base : Expr) (key : Key)
    | negate (arg : Expr)
    | choose (test yes no : Expr)
    | object (fields : Config)
    | globalUndefined
    | logical (op : Logic) (left right : Expr)
    | array (items : Values)
    | call (slot : Nat) (binding : Nat × Nat) (args : Values)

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

structure Machine (S V : Type) where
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

def next (x : Step S V A) (k : S → A → Step S V B) : Step S V B :=
  match x with
  | (s, .error v) => (s, .error v)
  | (s, .ok a) => k s a

def takeRight (m : Machine S V) (v : V) : Logic → Bool
  | .andThen => m.truth v
  | .orElse => !m.truth v
  | .nullish => m.nullish v

mutual
  def eval (m : Machine S V) (s : S) : Expr → Step S V V
    | .literal token => (s, .ok (m.literal token))
    | .read slot => m.read s slot
    | .get base k => next (eval m s base) fun t v => m.get t v k
    | .negate arg => next (eval m s arg) fun t v => (t, .ok (m.boolean (!m.truth v)))
    | .choose test yes no => next (eval m s test) fun t v =>
      if m.truth v then eval m t yes else eval m t no
    | .object fields => next (build m s fields) m.object
    | .globalUndefined => m.globalUndefined s
    | .logical op left right => next (eval m s left) fun t v =>
      if takeRight m v op then eval m t right else (t, .ok v)
    | .array items => next (evalValues m s items) m.array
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

end Parity.PropLinks
