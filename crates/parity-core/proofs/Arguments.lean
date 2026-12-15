namespace Parity.PropLinks
open DataProps

mutual
  inductive Expr where
    | literal (token : Nat)
    | read (slot : Nat)
    | get (base : Expr) (key : Key)
    | negate (arg : Expr)
    | choose (test yes no : Expr)
    | object (fields : Config)
    | jsx (factory tag : Expr) (fields : Config)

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
  jsx : S → V → V → Entries V → Step S V V

variable {S V R A B : Type}

def next (x : Step S V A) (k : S → A → Step S V B) : Step S V B :=
  match x with
  | (s, .error v) => (s, .error v)
  | (s, .ok a) => k s a

mutual
  def eval (m : Machine S V) (s : S) : Expr → Step S V V
    | .literal token => (s, .ok (m.literal token))
    | .read slot => m.read s slot
    | .get base k => next (eval m s base) fun t v => m.get t v k
    | .negate arg => next (eval m s arg) fun t v => (t, .ok (m.boolean (!m.truth v)))
    | .choose test yes no => next (eval m s test) fun t v =>
      if m.truth v then eval m t yes else eval m t no
    | .object fields => next (build m s fields) m.object
    | .jsx factory tag fields => next (eval m s factory) fun t f =>
      next (eval m t tag) fun u component =>
        next (build m u fields) fun w entries => m.jsx w f component entries

  def build (m : Machine S V) (s : S) : Config → Step S V (Entries V)
    | .empty => (s, .ok [])
    | .put k value tail => next (eval m s value) fun t v =>
      next (build m t tail) fun u rest => (u, .ok ((k, v) :: rest))
    | .branch test yes no tail => next (eval m s test) fun t v =>
      next (if m.truth v then build m t yes else build m t no) fun u prefixEntries =>
        next (build m u tail) fun w rest => (w, .ok (prefixEntries ++ rest))
end

def allKeys : Config → (List Key → Bool) → Bool
  | .empty, test => test []
  | .put k _ tail, test => allKeys tail (fun ks => test (k :: ks))
  | .branch _ yes no tail, test =>
    let both := fun ks => allKeys tail (fun rest => test (ks ++ rest))
    allKeys yes both && allKeys no both

def checked (test : List Key → Bool) : Step S V (Entries V) → Prop
  | (_, .error _) => True
  | (_, .ok entries) => test (entries.map Prod.fst) = true

theorem keyAppend (a b : Entries V) :
    (a ++ b).map Prod.fst = a.map Prod.fst ++ b.map Prod.fst := by
  induction a with
  | nil => rfl
  | cons x xs ih => exact congrArg (List.cons x.1) ih

theorem appendChecked (x : Step S V (Entries V)) (test : List Key → Bool)
    (front : Entries V) (ok : checked (fun ks => test (front.map Prod.fst ++ ks)) x) :
    checked test (next x fun w rest => (w, .ok (front ++ rest))) := by
  cases x with
  | mk s r =>
    cases r with
    | error => trivial
    | ok rest =>
      change test ((front ++ rest).map Prod.fst) = true
      rw [keyAppend]
      exact ok

theorem builds (m : Machine S V) (s : S) (c : Config) (test : List Key → Bool)
    (ok : allKeys c test = true) : checked test (build m s c) := by
  cases c with
  | empty => exact ok
  | put key value tail =>
    rw [build]
    cases eval m s value with
    | mk t r =>
      cases r with
      | error => trivial
      | ok v =>
        have h := builds m t tail (fun ks => test (key :: ks)) ok
        unfold next
        dsimp only
        cases eq : build m t tail with
        | mk u a =>
          cases a with
          | error => trivial
          | ok entries => rw [eq] at h; exact h
  | branch cond yes no tail =>
    rw [build]
    let both := fun ks => allKeys tail (fun rest => test (ks ++ rest))
    change (allKeys yes both && allKeys no both) = true at ok
    cases hy : allKeys yes both <;> rw [hy] at ok
    · contradiction
    cases eval m s cond with
    | mk t r =>
      cases r with
      | error => trivial
      | ok v =>
        let head := if m.truth v then build m t yes else build m t no
        have h : checked both head := by
          unfold head
          cases m.truth v
          · exact builds m t no both ok
          · exact builds m t yes both hy
        change checked test (next head fun u xs =>
          next (build m u tail) fun w rest => (w, .ok (xs ++ rest)))
        cases eq : head with
        | mk u a =>
          cases a with
          | error => trivial
          | ok xs => rw [eq] at h; exact appendChecked (build m u tail) test xs (builds m u tail _ h)
termination_by structural c

def property (lookup : V → Option V) (inherited : Key → Option V) (k : Key) :
    Entries V → Option V
  | [] => inherited k
  | (name, value) :: tail => if k = name then lookup value else property lookup inherited k tail

def invoke (writable : Bool) (lookup : V → Option V) (inherited : Key → Option V)
    (bs : List (Binding Key V)) (collect : Bool)
    (body : S → List (Option V) → Option (Entries V) → R)
    (result : Step S V (Entries V)) : Step S V R :=
  next result fun t entries =>
    let props : Props Key V := ⟨fun k => property lookup inherited k entries, entries⟩
    (t, .ok (observe writable props bs collect (body t)))

def ArgumentsAgree (a b : Config) (fields : List Key) (collect : Bool) : Prop :=
  ∀ {S V R : Type} (m : Machine S V) (s : S) (lookup : V → Option V)
    (inherited fallback : Key → Option V) (body : S → List (Option V) → Option (Entries V) → R),
    let bs := pattern fields fallback
    checked valid (build m s a) ∧ build m s a = build m s b ∧
    invoke true lookup inherited bs collect body (build m s a) =
      invoke false lookup inherited bs collect body (build m s b)

theorem arguments (a b : Config) (fields : List Key) (collect : Bool)
    (same : a = b) (ok : allKeys a valid = true) : ArgumentsAgree a b fields collect := by
  cases same
  intro S V R m s lookup inherited fallback body
  refine ⟨builds m s a valid ok, rfl, ?_⟩
  cases build m s a with
  | mk t result =>
    cases result with
    | error => rfl
    | ok entries =>
      unfold invoke next
      dsimp only
      rw [relocation]

#print axioms arguments
end Parity.PropLinks
