namespace Parity.PropLinks
open DataProps

namespace Init

abbrev ImportRef := Nat × Nat
abbrev Field := Key × Option Nat

inductive Pattern where
  | single
  | record (fields : List Field)

inductive Source where
  | argument (index : Nat)
  | call (binding : ImportRef)

abbrev Steps := List (Source × Pattern)

structure Inputs (S V : Type) where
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

def obtain (io : Inputs S V) (effects : Effects S V) (args : List V) (s : S) :
    Source → Step S V V
  | .argument i => (s, .ok ((atIndex args i).getD io.undef))
  | .call name => next (io.live s name) effects.call0

def prepare (m : Machine S V) (io : Inputs S V) (effects : Effects S V)
    (args : List V) (s : S) : Steps → Step S V (List V)
  | [] => (s, .ok [])
  | (source, pat) :: tail =>
    next (obtain io effects args s source) fun t v =>
      next (bind m io t v pat) fun u bound =>
        next (prepare m io effects args u tail) fun w rest => (w, .ok (bound ++ rest))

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
    cases obtain io effects args s head.1 with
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
