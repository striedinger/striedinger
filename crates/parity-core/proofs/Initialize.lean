namespace Parity.PropLinks
open DataProps

namespace Init

abbrev ImportRef := Nat × Nat
abbrev Field := Key × Option Nat

inductive Pattern where
  | single
  | record (fields : List Field)

inductive Finish where
  | direct
  | nullishFallback
  | guardError (message : Nat)

inductive Body where
  | result (value : Expr)
  | raise (value : Expr)
  | forward (moduleId : Nat) (binding : ImportRef) (slot : Nat) (finish : Finish)

structure External (S V : Type) where
  read : S → Nat → ImportRef → Step S V V
  capture : S → Nat → Nat → Step S V V
  call1 : S → V → V → Step S V V
  globalUndefined : S → Step S V V
  globalError : S → Step S V V
  construct : S → V → V → Step S V V

inductive Source where
  | argument (index : Nat)
  | call (binding : ImportRef)
  | linked (binding : ImportRef) (body : Body)

abbrev Steps := List (Source × Pattern)

structure Inputs (S V : Type) where
  external : External S V
  undef : V
  isUndefined : V → Bool
  nullish : V → Bool
  typeError : S → S × V
  live : S → ImportRef → Step S V V

variable {S V R : Type}

def fetch (m : Machine S V) (io : Inputs S V) (base : V) (s : S) :
    List Field → Step S V (List V)
  | [] => (s, .ok [])
  | (k, fallback) :: tail =>
    next (m.get s base k) fun t raw =>
      let v := match fallback with
        | some token => if io.isUndefined raw then m.literal token else raw
        | none => raw
      next (fetch m io base t tail) fun u vs => (u, .ok (v :: vs))

def bind (m : Machine S V) (io : Inputs S V) (s : S) (v : V) :
    Pattern → Step S V (List V)
  | .single => (s, .ok [v])
  | .record fields =>
    if io.nullish v then
      let (t, err) := io.typeError s
      (t, .error err)
    else fetch m io v s fields

def atIndex {A : Type} : List A → Nat → Option A
  | [], _ => none
  | x :: _, 0 => some x
  | _ :: tail, i+1 => atIndex tail i

def execute (m : Machine S V) (io : Inputs S V) (s : S) : Body → Step S V V
  | .result expr => eval m s expr
  | .raise expr => next (eval m s expr) fun t v => (t, .error v)
  | .forward home name slot finish =>
    let ext := io.external
    next (ext.read s home name) fun t op =>
      next (ext.capture t home slot) fun u arg =>
        next (ext.call1 u op arg) fun w v =>
          match finish with
          | .direct => (w, .ok v)
          | .nullishFallback => if io.nullish v then ext.globalUndefined w else (w, .ok v)
          | .guardError key =>
            if m.truth v then (w, .ok v)
            else next (ext.globalError w) fun a ctor =>
              next (ext.construct a ctor (m.literal key)) fun b err => (b, .error err)

def obtain (m : Machine S V) (io : Inputs S V) (effects : Effects S V) (args : List V) (s : S) :
    Source → Step S V V
  | .argument i => (s, .ok ((atIndex args i).getD io.undef))
  | .call name => next (io.live s name) effects.call0
  | .linked name body => next (io.live s name) fun t _ => execute m io t body

def prepare (m : Machine S V) (io : Inputs S V) (effects : Effects S V)
    (args : List V) (s : S) : Steps → Step S V (List V)
  | [] => (s, .ok [])
  | (source, pat) :: tail =>
    next (obtain m io effects args s source) fun t v =>
      next (bind m io t v pat) fun u bound =>
        next (prepare m io effects args u tail) fun w rest => (w, .ok (bound ++ rest))

def linked (steps : Steps) : Bool :=
  steps.foldr (fun step rest => match step.1 with
    | .call _ => false
    | .argument _ => rest
    | .linked _ _ => rest) true

def withoutCalls (actions : List Action) : Bool :=
  actions.foldr (fun a rest => match a.op with
    | .call0 _ _ => false
    | .evaluate _ => rest
    | .storeSlot _ _ => rest
    | .fragment => rest) true

theorem prepared (m : Machine S V) (io : Inputs S V) (e f : Effects S V)
    (args : List V) (s : S) (steps : Steps) (h : linked steps = true) :
    prepare m io e args s steps = prepare m io f args s steps := by
  induction steps generalizing s with
  | nil => rfl
  | cons head tail ih =>
    cases head with
    | mk source pat =>
      have eq : obtain m io e args s source = obtain m io f args s source := by
        cases source with
        | call _ => cases h
        | _ => rfl
      have rest : linked tail = true := by
        cases source with
        | call _ => cases h
        | _ => exact h
      rw [prepare, prepare, eq]
      apply nextSame rfl
      intro t v
      apply nextSame rfl
      intro u vs
      rw [ih u rest]

def Independent (steps : Steps) (actions : List Action) : Prop :=
  ∀ {S V : Type} (m : Machine S V) (io : Inputs S V) (e : Effects S V)
    (call : S → V → Step S V V) (args : List V) (s : S) (k : Fragments S V),
    prepare m io e args s steps = prepare m io { e with call0 := call } args s steps ∧
    walk m e k s actions = walk m { e with call0 := call } k s actions

theorem independentCalls (steps : Steps) (actions : List Action)
    (h : linked steps = true) (w : withoutCalls actions = true) : Independent steps actions := by
  intro S V m io e call args s k
  refine ⟨prepared _ _ _ _ _ _ _ h, ?_⟩
  induction actions generalizing s with
  | nil => rfl
  | cons a tail ih =>
    have both : perform m e k a s = perform m { e with call0 := call } k a s ∧
        withoutCalls tail = true := by
      cases a with
      | mk role start finish op =>
        cases op with
        | call0 _ _ => cases w
        | _ => exact ⟨rfl, w⟩
    change advance m e k a (fun t => walk m e k t tail) s =
      advance m { e with call0 := call } k a (fun t => walk m { e with call0 := call } k t tail) s
    unfold advance
    apply nextSame both.1
    intro t v
    dsimp only
    rw [ih both.2 t]

#print axioms independentCalls

def width : Pattern → Nat
  | .single => 1
  | .record fields => fields.length

def size : Steps → Nat
  | [] => 0
  | (_, pat) :: rest => width pat + size rest

def fits (n : Nat) (result : Step S V (List V)) : Prop :=
  match result.2 with
  | .ok vs => vs.length = n
  | .error _ => True

theorem fetchSize (m : Machine S V) (io : Inputs S V) (v : V) (s : S) (fs : List Field) :
    fits fs.length (fetch m io v s fs) := by
  induction fs generalizing s with
  | nil => rfl
  | cons f tail ih =>
    rw [fetch]
    cases m.get s v f.1 with
    | mk t r =>
      cases r with
      | error => trivial
      | ok raw =>
        unfold next
        dsimp only
        have h := ih t
        cases eq : fetch m io v t tail with
        | mk u out =>
          cases out with
          | error => trivial
          | ok vs =>
            rw [eq] at h
            exact congrArg Nat.succ h

theorem bindSize (m : Machine S V) (io : Inputs S V) (v : V) (s : S) (p : Pattern) :
    fits (width p) (bind m io s v p) := by
  cases p with
  | single => rfl
  | record fs =>
    rw [bind]
    cases io.nullish v
    · exact fetchSize m io v s fs
    · trivial

theorem appendSize (xs ys : List V) : (xs ++ ys).length = xs.length + ys.length := by
  induction xs with
  | nil => exact (Nat.zero_add _).symm
  | cons x xs ih =>
    exact (congrArg Nat.succ ih).trans (Nat.succ_add _ _).symm

theorem initializedSize (m : Machine S V) (io : Inputs S V) (effects : Effects S V)
    (args : List V) (s : S) (steps : Steps) :
    fits (size steps) (prepare m io effects args s steps) := by
  induction steps generalizing s with
  | nil => rfl
  | cons head tail ih =>
    rw [prepare]
    cases obtain m io effects args s head.1 with
    | mk t r =>
      cases r with
      | error => trivial
      | ok v =>
        unfold next
        dsimp only
        have hp := bindSize m io v t head.2
        cases e : bind m io t v head.2 with
        | mk u a =>
          cases a with
          | error => trivial
          | ok vs =>
            rw [e] at hp
            dsimp only
            have ht := ih u
            cases g : prepare m io effects args u tail with
            | mk w b =>
              cases b with
              | error => trivial
              | ok rest =>
                rw [g] at ht
                change (vs ++ rest).length = width head.2 + size tail
                change vs.length = width head.2 at hp
                change rest.length = size tail at ht
                rw [appendSize, hp, ht]

def locate : List Nat → Nat → Nat
  | [], k => k
  | x :: xs, k => if x == k then 0 else (locate xs k).succ

def addressed (steps : Steps) (imports : List ImportRef) (slots : List Nat) (c : Config) : Bool :=
  slots.length == size steps + imports.length &&
    independent (slots.zip slots) && (configReads c).all slots.contains

def environment (m : Machine S V) (io : Inputs S V) (imports : List ImportRef)
    (vs : List V) : Machine S V :=
  { m with read := fun s i =>
      match atIndex vs i with
      | some v => (s, .ok v)
      | none =>
        match atIndex imports (i - vs.length) with
        | some name => io.live s name
        | none => m.read s (i - vs.length - imports.length) }

structure Remainder (S V : Type) where
  fragments : List V → Fragments S V
  gap : List V → S → Step S V Route

def assumptions (path : Option (List Action)) (l r : Remainder S V) : Prop :=
  match path with
  | some actions => ∀ vs, Correspond actions (l.fragments vs) (r.fragments vs)
  | none => ∀ vs s, l.gap vs s = r.gap vs s

def route (path : Option (List Action)) (m : Machine S V) (effects : Effects S V)
    (k : Remainder S V) (vs : List V) (s : S) : Step S V Route :=
  match path with
  | some actions => walk m effects (k.fragments vs) s actions
  | none => k.gap vs s

def run (steps : Steps) (imports : List ImportRef) (slots : List Nat) (path : Option (List Action))
    (c : Config) (fields : List Key) (collect writable : Bool)
    (m : Machine S V) (io : Inputs S V) (effects : Effects S V) (k : Remainder S V)
    (args : List V) (s : S) (lookup : V → Option V) (inherited fallback : Key → Option V)
    (body : S → List (Option V) → Option (Entries V) → R) :=
  next (prepare m io effects args s steps) fun t vs =>
    let frame := remap (environment m io imports vs) (locate slots)
    let p := route path frame effects k vs t
    let bs := pattern fields fallback
    (p.1, .ok (vs, p, follow p (fun u => build frame u c),
      follow p (fun u => invoke writable lookup inherited bs collect body (build frame u c))))

def Agree (x y : Steps) (ix iy : List ImportRef) (left right : List Nat)
    (path : Option (List Action)) (a b : Config) (fields : List Key) (collect : Bool) : Prop :=
  addressed x ix left a = true ∧ addressed y iy right b = true ∧
  ∀ {S V R : Type} (m : Machine S V) (io : Inputs S V) (effects : Effects S V)
    (l r : Remainder S V) (args : List V) (s : S) (lookup : V → Option V)
    (inherited fallback : Key → Option V) (body : S → List (Option V) → Option (Entries V) → R),
    assumptions path l r →
    fits (size x) (prepare m io effects args s x) ∧
    run x ix left path a fields collect true m io effects l args s lookup inherited fallback body =
    run y iy right path b fields collect false m io effects r args s lookup inherited fallback body

theorem prove (x y : Steps) (ix iy : List ImportRef) (left right : List Nat)
    (path : Option (List Action)) (a b : Config) (fields : List Key) (collect : Bool)
    (hx : addressed x ix left a = true) (hy : addressed y iy right b = true)
    (steps : x = y) (imports : ix = iy)
    (same : renameConfig (locate left) a = renameConfig (locate right) b)
    (validKeys : allKeys (renameConfig (locate left) a) valid = true)
    (samePath : (match path with | some _ => left | none => right) = right) :
    Agree x y ix iy left right path a b fields collect := by
  cases steps
  cases imports
  refine ⟨hx, hy, ?_⟩
  intro S V R m io effects l r args s lookup inherited fallback body h
  refine ⟨initializedSize m io effects args s x, ?_⟩
  unfold run
  apply nextSame rfl
  intro t vs
  let base := environment m io ix vs
  have eq : route path (remap base (locate left)) effects l vs t =
      route path (remap base (locate right)) effects r vs t := by
    cases path with
    | none => exact h vs t
    | some actions =>
      change left = right at samePath
      cases samePath
      exact sameRoute _ _ _ _ _ _ (h vs)
  dsimp only
  unfold base at eq
  rw [eq]
  have buildEq (u : S) :
      build (remap base (locate left)) u a = build (remap base (locate right)) u b := by
    rw [← buildRename, ← buildRename, same]
  have invokeEq (u : S) :
      invoke true lookup inherited (pattern fields fallback) collect body (build (remap base (locate left)) u a) =
      invoke false lookup inherited (pattern fields fallback) collect body (build (remap base (locate right)) u b) := by
    rw [← buildRename, ← buildRename]
    exact (arguments _ _ fields collect same validKeys base u lookup inherited fallback body).2.2
  rw [sameFollow _ _ _ buildEq, sameFollow _ _ _ invokeEq]

#print axioms prove
end Init
end Parity.PropLinks
