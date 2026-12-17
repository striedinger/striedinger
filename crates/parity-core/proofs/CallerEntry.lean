namespace Parity.PropLinks

inductive Role where
  | declaration
  | effect
  | factory
  | tag
  | field
  | element
  | truthy
  | falsy
  | nullish

inductive Target where
  | cell (slot : Nat)
  | imported (specifier name : Nat)
  | moduleCell (code offset : Nat)
  | globalName

structure Declaration where
  name : Nat
  code : Nat
  arity : Nat
  asynchronous : Bool
  captures : List (Nat × Target)

inductive Operation where
  | evaluate (value : Expr)
  | storeSlot (slot : Nat) (value : Expr)
  | hoist (slot : Nat) (info : Declaration)
  | iterate (slots : List (Option Nat)) (value : Expr)
  | call0 (slot callee : Nat)
  | fragment

structure Action where
  role : Role
  start : Nat
  finish : Nat
  op : Operation

structure Effects (S V : Type) where
  iterator : IteratorOps S V
  declare : S → Declaration → S × V
  storeSlot : S → Nat → V → S
  call0 : S → V → Step S V V

abbrev Fragments (S V : Type) := Action → S → Step S V V

variable {S V R A : Type}

def perform (m : Machine S V) (effects : Effects S V) (external : Fragments S V)
    (a : Action) (s : S) : Step S V V :=
  match a.op with
  | .evaluate e => eval m s e
  | .storeSlot slot e =>
    next (eval m s e) fun t v => (effects.storeSlot t slot v, .ok v)
  | .hoist slot info =>
    let (t, v) := effects.declare s info
    (effects.storeSlot t slot v, .ok v)
  | .iterate slots e =>
    next (eval m s e) fun t v =>
      next (effects.iterator.bindPattern m effects.storeSlot t v slots) fun u _ => (u, .ok v)
  | .call0 slot callee =>
    next (m.read s callee) fun t f =>
      next (effects.call0 t f) fun u v => (effects.storeSlot u slot v, .ok v)
  | .fragment => external a s

def continues (m : Machine S V) (role : Role) (v : V) : Bool :=
  match role with
  | .truthy => takeRight m v .andThen
  | .falsy => takeRight m v .orElse
  | .nullish => takeRight m v .nullish
  | .declaration | .effect | .factory | .tag | .field | .element => true

inductive Route where
  | reached
  | bypass (atByte : Nat)

def advance (m : Machine S V) (effects : Effects S V) (external : Fragments S V)
    (a : Action) (rest : S → Step S V Route) (s : S) : Step S V Route :=
  next (perform m effects external a s) fun t v =>
    if continues m a.role v then rest t else (t, .ok (.bypass a.start))

def walk (m : Machine S V) (effects : Effects S V) (external : Fragments S V)
    (s : S) (actions : List Action) : Step S V Route :=
  actions.foldr (advance m effects external) (fun t => (t, .ok .reached)) s

def Correspond (actions : List Action) (left right : Fragments S V) : Prop :=
  ∀ a ∈ actions, a.op = .fragment → ∀ s, left a s = right a s

theorem sameRoute (m : Machine S V) (effects : Effects S V)
    (left right : Fragments S V) (s : S) (actions : List Action)
    (ok : Correspond actions left right) :
    walk m effects left s actions = walk m effects right s actions := by
  induction actions generalizing s with
  | nil => rfl
  | cons a rest ih =>
    have head : perform m effects left a s = perform m effects right a s := by
      unfold perform
      cases h : a.op with
      | fragment => exact ok a (List.Mem.head _) h s
      | _ => rfl
    have tail : Correspond rest left right :=
      fun b mem => ok b (List.Mem.tail _ mem)
    change advance m effects left a (fun t => walk m effects left t rest) s =
      advance m effects right a (fun t => walk m effects right t rest) s
    unfold advance
    rw [head]
    cases perform m effects right a s with
    | mk t result =>
      cases result with
      | error => rfl
      | ok v =>
        unfold next
        dsimp only
        rw [ih t tail]

def follow (path : Step S V Route) (run : S → Step S V A) : Step S V (Option A) :=
  next path fun t route =>
    match route with
    | .bypass _ => (t, .ok none)
    | .reached => next (run t) fun u v => (u, .ok (some v))

theorem sameFollow (path : Step S V Route) (left right : S → Step S V A)
    (same : ∀ t, left t = right t) : follow path left = follow path right := by
  cases path with
  | mk t result =>
    cases result with
    | error => rfl
    | ok route =>
      cases route with
      | bypass => rfl
      | reached =>
        unfold follow next
        dsimp only
        rw [same t]

def EntryAgree (before after : List Action) (a b : Config)
    (fields : List Key) (collect : Bool) : Prop :=
  ∀ {S V R : Type} (m : Machine S V) (effects : Effects S V)
    (left right : Fragments S V) (s : S) (lookup : V → Option V)
    (inherited fallback : Key → Option V) (body : S → List (Option V) → Option (Entries V) → R),
    Correspond before left right →
    let p := walk m effects left s before
    let q := walk m effects right s after
    let bs := pattern fields fallback
    p = q ∧
    follow p (fun t => build m t a) = follow q (fun t => build m t b) ∧
    follow p (fun t => invoke true lookup inherited bs collect body (build m t a)) =
      follow q (fun t => invoke false lookup inherited bs collect body (build m t b))

theorem entry (before after : List Action) (a b : Config) (fields : List Key) (collect : Bool)
    (same : before = after) (args : ArgumentsAgree a b fields collect) :
    EntryAgree before after a b fields collect := by
  cases same
  intro S V R m effects left right s lookup inherited fallback body ok
  have h := sameRoute m effects left right s before ok
  dsimp only
  rw [h]
  exact ⟨rfl, sameFollow _ _ _ (fun t => (args m t lookup inherited fallback body).2.1),
    sameFollow _ _ _ (fun t => (args m t lookup inherited fallback body).2.2)⟩

def modeled : Operation → Bool
  | .fragment => false
  | .iterate _ _ | .hoist _ _ | .evaluate _ | .storeSlot _ _ | .call0 _ _ => true

def closed : List Action → Bool
  | [] => true
  | a :: rest => modeled a.op && closed rest

theorem noFragments (actions : List Action) (ok : closed actions = true) :
    ∀ {S V : Type} (left right : Fragments S V), Correspond actions left right := by
  intro S V left right
  induction actions with
  | nil => intro a mem; cases mem
  | cons a rest ih =>
    change (modeled a.op && closed rest) = true at ok
    cases h : modeled a.op <;> rw [h] at ok
    · contradiction
    intro b mem
    cases mem with
    | head => intro f; rw [f] at h; contradiction
    | tail _ t => exact ih ok b t

#print axioms entry
#print axioms noFragments
end Parity.PropLinks
