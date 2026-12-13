namespace Parity.QueryPage

abbrev Key := List Nat

inductive Node where
  | element (tag : Nat) (props : List (Key × Option Nat)) (children : List Node)

def pick : List Node → Nat → Option Node
  | [], _ => none
  | child :: _, 0 => some child
  | _ :: tail, i + 1 => pick tail i

def follow (node : Node) : List Nat → Option Node
  | [] => some node
  | i :: rest =>
    match node with
    | .element _ _ children =>
      match pick children i with
      | none => none
      | some child => follow child rest

structure Page where
  root : Node
  path : List Nat
  suspense : Nat
  loader : Nat
  key : Key
  parameter : Nat

def access (page : Page) (children : List Node) : Option Nat :=
  match children with
  | [] => none
  | .element tag props _ :: tail =>
    match tail with
    | [] => match tag == page.loader with
      | true => (props.lookup page.key).join
      | false => none
    | _ :: _ => none

def slot (page : Page) : Option Nat :=
  match follow page.root page.path with
  | none => none
  | some (.element parent _ children) =>
    match parent == page.suspense with
    | true => access page children
    | false => none

def Forwards (page : Page) : Prop :=
  ∀ {Value : Type} (env : Nat → Value), (slot page).map env = some (env page.parameter)

theorem verify (page : Page) (checked : slot page = some page.parameter) : Forwards page := by
  intro Value env
  rw [checked]
  rfl

#print axioms verify
end Parity.QueryPage
