namespace Parity.Lazy

abbrev Bytes := List Nat
structure Request where
  owner : Bytes
  specifier : Bytes
  target : Bytes

inductive Kind where
  | thenCall
  | awaitCall

structure Site where
  request : Request
  key : Bytes
  kind : Kind

inductive Result (V : Type) where
  | pending
  | returned (value : V)
  | rejected (reason : V)
  | diverges

inductive Event (V : Type) where
  | request (name : Request)
  | returnedPromise
  | external (effect : V)
  | read (object : V) (key : Bytes)
  | fulfillDefault (value : V)
  | reject (reason : V)

abbrev Trace (V : Type) := List (Event V)

variable {V : Type}

def project (key : Bytes) (get : V → Bytes → Result V) (obj : V) : Trace V :=
  .read obj key :: match get obj key with
    | .returned value => [.fulfillDefault value]
    | .rejected reason => [.reject reason]
    | .pending | .diverges => []

def thenReaction (key : Bytes) (get : V → Bytes → Result V) : Result V → Trace V
  | .returned obj => project key get obj
  | .rejected reason => [.reject reason]
  | .pending | .diverges => []

inductive Resume (V : Type) where
  | normal (value : V)
  | thrown (reason : V)

def resume (key : Bytes) (get : V → Bytes → Result V) : Resume V → Trace V
  | .normal obj => project key get obj
  | .thrown reason => [.reject reason]

def observe (site : Site) (load : Request → Result V) (get : V → Bytes → Result V)
    (interleaving : List V) : Trace V :=
  let settlement := load site.request
  let start := [Event.request site.request, Event.returnedPromise]
  start ++ interleaving.map Event.external ++ match site.kind with
    | .thenCall => thenReaction site.key get settlement
    | .awaitCall =>
      match settlement with
      | .returned obj => resume site.key get (.normal obj)
      | .rejected reason => resume site.key get (.thrown reason)
      | .pending | .diverges => []

def Agreement (a b : Site) : Prop :=
  ∀ {A : Type} (load : Request → Result A) (get : A → Bytes → Result A) (interleaving : List A),
    observe a load get interleaving = observe b load get interleaving

theorem verify (a b : Site) (sameRequest : a.request = b.request)
    (sameKey : a.key = b.key) : Agreement a b := by
  intro A load get interleaving
  unfold observe
  rw [sameRequest, sameKey]
  cases load b.request <;> cases a.kind <;> cases b.kind <;> rfl

#print axioms verify

end Parity.Lazy
