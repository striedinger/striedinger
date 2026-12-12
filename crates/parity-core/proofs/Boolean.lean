namespace Parity.Boolean

open Parity.Source

inductive Term where
  | ref (name : Identifier)
  | lit (value : Bool)
  | branch (test yes no : Term)
  | localDef (name : Identifier) (value body : Term)

inductive Expr where
  | input (index : Nat)
  | lit (value : Bool)
  | branch (test yes no : Expr)

def evaluate (inputs : Nat → Bool) : Expr → Bool
  | .input i => inputs i
  | .lit b => b
  | .branch c t e => bif evaluate inputs c then evaluate inputs t else evaluate inputs e

def lower (env : Env Expr) : Term → Option Expr
  | .ref name => env name
  | .lit b => some (.lit b)
  | .branch c t e => return .branch (← lower env c) (← lower env t) (← lower env e)
  | .localDef name value body => do
    let v ← lower env value
    lower (extend env name v) body

def interpret (env : Env Bool) : Term → Option Bool
  | .ref name => env name
  | .lit b => some b
  | .branch c t e => do
    if ← interpret env c then interpret env t else interpret env e
  | .localDef name value body => do
    let v ← interpret env value
    interpret (extend env name v) body

theorem lowering_correct (inputs : Nat → Bool) (env : Env Expr) (term : Term) (ir : Expr)
    (valid : lower env term = some ir) :
    interpret (mapEnv (evaluate inputs) env) term = some (evaluate inputs ir) := by
  induction term generalizing env ir with
  | ref =>
    simp only [lower] at valid
    simp [interpret, mapEnv, valid]
  | lit =>
    simp [lower] at valid
    subst ir
    rfl
  | branch c t e hc ht he =>
    cases dc : lower env c <;> cases dt : lower env t <;> cases de : lower env e <;>
      simp [lower, dc, dt, de] at valid
    subst ir
    simp [interpret, hc _ _ dc, ht _ _ dt, he _ _ de, evaluate]
    split <;> rfl
  | localDef name value body hv hb =>
    cases v : lower env value with
    | none => simp [lower, v] at valid
    | some bound =>
      simp [lower, v] at valid
      rw [interpret, hv _ _ v]
      have h := hb (extend env name bound) ir valid
      rw [map_extend] at h
      exact h

def kwTrue : Bytes := [116,114,117,101]
def kwFalse : Bytes := [102,97,108,115,101]
def tyBoolean : Bytes := [98,111,111,108,101,97,110]

def annotation (ts : Bool) (s : Bytes) : Option Bytes := do
  if let 58 :: more := skip s then
    guard ts
    let (name, rest) ← word more
    guard (name == tyBoolean)
    return rest
  return s

def parameters : Nat → Bool → Bytes → List Identifier → Option (List Identifier × Bytes)
  | 0, _, _, _ => none
  | fuel + 1, ts, s, names => do
    let (name, rest) ← word s
    guard (!names.contains name)
    let tail ← annotation ts rest
    match skip tail with
    | 44 :: more => parameters fuel ts more (name :: names)
    | 41 :: more => return ((name :: names).reverse, more)
    | _ => none

mutual
  def expression : Nat → Nat → Bytes → Option (Term × Bytes)
    | 0, _, _ => none
    | fuel + 1, minPrec, s => do
      let (left, rest) ← match skip s with
        | 33 :: more => do
          let (a, tail) ← expression fuel 4 more
          pure (Term.branch a (.lit false) (.lit true), tail)
        | 40 :: more => do
          let (a, tail) ← expression fuel 1 more
          let 41 :: next := skip tail | none
          pure (a, next)
        | _ => do
          let (name, tail) ← word s
          if name == kwTrue then pure (Term.lit true, tail)
          else if name == kwFalse then pure (Term.lit false, tail)
          else pure (Term.ref name, tail)
      chain fuel minPrec left rest

  def chain : Nat → Nat → Term → Bytes → Option (Term × Bytes)
    | 0, _, _, _ => none
    | fuel + 1, minPrec, left, s => do
      match skip s with
      | 38 :: 38 :: more =>
        if minPrec > 3 then return (left, s)
        let (right, tail) ← expression fuel 4 more
        chain fuel minPrec (.branch left right (.lit false)) tail
      | 124 :: 124 :: more =>
        if minPrec > 2 then return (left, s)
        let (right, tail) ← expression fuel 3 more
        chain fuel minPrec (.branch left (.lit true) right) tail
      | 63 :: more =>
        if minPrec > 1 then return (left, s)
        let (yes, middle) ← expression fuel 1 more
        let 58 :: next := skip middle | none
        let (no, tail) ← expression fuel 1 next
        return (.branch left yes no, tail)
      | _ => return (left, s)
end

def block : Nat → Bool → List Identifier → Bytes → Option (Term × Bytes)
  | 0, _, _, _ => none
  | fuel + 1, ts, names, s => do
    let (keyword, rest) ← word s
    if keyword == kwReturn then
      let tail := rest.dropWhile horizontal
      guard (tail.head? != some 10 && tail.head? != some 13)
      let (result, more) ← expression 128 1 tail
      let 125 :: next := skip (optionalSemi more) | none
      return (result, next)
    guard (keyword == kwConst)
    let (name, more) ← word rest
    guard (!names.contains name)
    let 61 :: init := skip (← annotation ts more) | none
    let (value, tail) ← expression 128 1 init
    let 59 :: next := skip tail | none
    let (body, last) ← block fuel ts (name :: names) next
    return (.localDef name value body, last)

def parse (ts : Bool) (bytes : Bytes) : Option (List Identifier × Term) := do
  let (keyword, rest) ← word bytes
  let arrow := keyword == kwConst
  guard (arrow || keyword == kwFunction)
  let (_, rest) ← word rest
  let start ← if arrow then do
      let 61 :: more := skip rest | none
      pure (skip more)
    else pure (skip rest)
  let (names, tail) ← match start with
    | 40 :: more => do
      let (names, rest) ← parameters 4 ts more []
      pure (names, ← annotation ts rest)
    | _ => do
      guard arrow
      let (name, rest) ← word start
      pure ([name], rest)
  let tail ← if arrow then do
      let 61 :: 62 :: more := tail.dropWhile horizontal | none
      pure more
    else pure tail
  let (term, last) ← match skip tail with
    | 123 :: more => block 17 ts names more
    | _ => if arrow then expression 128 1 tail else none
  guard ((skip (if arrow then optionalSemi last else last)).isEmpty)
  return (names, term)

def translate (ts : Bool) (bytes : Bytes) : Option (Nat × Expr) := do
  let (names, term) ← parse ts bytes
  return (names.length, ← lower (bindParams names .input) term)

def execute (ts : Bool) (bytes : Bytes) (inputs : Nat → Bool) : Option Bool := do
  let (names, term) ← parse ts bytes
  interpret (bindParams names inputs) term

theorem translation_correct (ts : Bool) (bytes : Bytes) (arity : Nat) (ir : Expr)
    (valid : translate ts bytes = some (arity, ir)) (inputs : Nat → Bool) :
    execute ts bytes inputs = some (evaluate inputs ir) := by
  unfold translate at valid
  unfold execute
  cases parsed : parse ts bytes with
  | none => simp [parsed] at valid
  | some program =>
    obtain ⟨names, term⟩ := program
    have bindings : bindParams names inputs = mapEnv (evaluate inputs) (bindParams names .input) := by
      funext key
      unfold mapEnv bindParams
      cases names.idxOf? key <;> rfl
    cases lowered : lower (bindParams names .input) term with
    | none => simp [parsed, lowered] at valid
    | some result =>
      simp [parsed, lowered] at valid
      change interpret (bindParams names inputs) term = _
      rw [bindings]
      exact lowering_correct inputs _ _ _ (valid.2 ▸ lowered)

#print axioms lowering_correct
#print axioms translation_correct
end Parity.Boolean
