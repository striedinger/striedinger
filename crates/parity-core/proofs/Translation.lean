namespace Parity.Source

open Parity.NumberModel

abbrev Identifier := List Nat

inductive Term where
  | ref (name : Identifier)
  | complement (value : Term)
  | intersection (left right : Term)
  | symmetricDifference (left right : Term)
  | union (left right : Term)
  | localDef (name : Identifier) (value body : Term)

abbrev Env (α : Type) := Identifier → Option α

def extend (env : Env α) (name : Identifier) (value : α) : Env α :=
  fun key => if key = name then some value else env key

def lower (env : Env Expr) : Term → Option Expr
  | .ref name => env name
  | .complement a => return .not (← lower env a)
  | .intersection a b => return .and (← lower env a) (← lower env b)
  | .symmetricDifference a b => return .xor (← lower env a) (← lower env b)
  | .union a b => return .or (← lower env a) (← lower env b)
  | .localDef name value body => do
    let v ← lower env value
    lower (extend env name v) body

def interpret (env : Env Number) : Term → Option Number
  | .ref name => env name
  | .complement a => return ofInt32 (~~~toInt32 (← interpret env a))
  | .intersection a b => return ofInt32 (toInt32 (← interpret env a) &&& toInt32 (← interpret env b))
  | .symmetricDifference a b => return ofInt32 (toInt32 (← interpret env a) ^^^ toInt32 (← interpret env b))
  | .union a b => return ofInt32 (toInt32 (← interpret env a) ||| toInt32 (← interpret env b))
  | .localDef name value body => do
    let v ← interpret env value
    interpret (extend env name v) body

def mapEnv (f : α → β) (env : Env α) : Env β :=
  fun key => (env key).map f

theorem map_extend (f : α → β) (env : Env α) (name : Identifier) (value : α) :
    mapEnv f (extend env name value) = extend (mapEnv f env) name (f value) := by
  funext key
  simp only [mapEnv, extend]
  split <;> rfl

theorem lowering_correct (inputs : Nat → Number) (env : Env Expr) (term : Term) :
    interpret (mapEnv (evaluate inputs) env) term = (lower env term).map (evaluate inputs) := by
  induction term generalizing env with
  | ref => rfl
  | complement a ih =>
    simp only [interpret, lower, ih]
    cases lower env a <;> rfl
  | intersection a b ha hb | symmetricDifference a b ha hb | union a b ha hb =>
    simp only [interpret, lower, ha, hb]
    cases lower env a <;> cases lower env b <;> rfl
  | localDef name value body hv hb =>
    simp only [interpret, lower, hv]
    cases lower env value with
    | none => rfl
    | some e =>
      have h := hb (extend env name e)
      rw [map_extend] at h
      exact h

#print axioms lowering_correct

abbrev Bytes := List Nat

def horizontal (c : Nat) : Bool := c == 32 || c == 9

def skip (s : Bytes) : Bytes := s.dropWhile fun c =>
  horizontal c || c == 10 || c == 13

def firstChar (c : Nat) : Bool :=
  (65 <= c && c <= 90) || (97 <= c && c <= 122) || c == 36 || c == 95

def nextChar (c : Nat) : Bool := firstChar c || (48 <= c && c <= 57)

def word (s : Bytes) : Option (Identifier × Bytes) := do
  let c :: rest := skip s | none
  guard (firstChar c)
  return (c :: rest.takeWhile nextChar, rest.dropWhile nextChar)

def kwConst : Bytes := [99,111,110,115,116]
def kwFunction : Bytes := [102,117,110,99,116,105,111,110]
def kwReturn : Bytes := [114,101,116,117,114,110]
def tyNumber : Bytes := [110,117,109,98,101,114]

def annotation (ts : Bool) (s : Bytes) : Option Bytes := do
  if let 58 :: more := skip s then
    guard ts
    let (name, rest) ← word more
    guard (name == tyNumber)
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

def precedence : Nat → Nat
  | 124 => 1
  | 94 => 2
  | 38 => 3
  | _ => 0

mutual
  def expression : Nat → Nat → Bytes → Option (Term × Bytes)
    | 0, _, _ => none
    | fuel + 1, minPrec, s => do
      let (left, rest) ←
        match skip s with
        | 126 :: more => do
          let (a, tail) ← expression fuel 4 more
          pure (Term.complement a, tail)
        | 40 :: more => do
          let (a, tail) ← expression fuel 1 more
          let 41 :: next := skip tail | none
          pure (a, next)
        | _ => do
          let (name, tail) ← word s
          pure (Term.ref name, tail)
      chain fuel minPrec left rest

  def chain : Nat → Nat → Term → Bytes → Option (Term × Bytes)
    | 0, _, _, _ => none
    | fuel + 1, minPrec, left, s => do
      let op :: rest := skip s | return (left, s)
      let prec := precedence op
      if prec < minPrec then return (left, s)
      let (right, tail) ← expression fuel (prec + 1) rest
      let term ← match op with
        | 38 => some (Term.intersection left right)
        | 94 => some (Term.symmetricDifference left right)
        | 124 => some (Term.union left right)
        | _ => none
      chain fuel minPrec term tail
end

def optionalSemi (s : Bytes) : Bytes :=
  match skip s with
  | 59 :: rest => rest
  | _ => s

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

def bindParams (names : List Identifier) (f : Nat → α) : Env α :=
  fun key => (names.idxOf? key).map f

def translate (ts : Bool) (bytes : Bytes) : Option (Nat × Expr) := do
  let (names, term) ← parse ts bytes
  return (names.length, ← lower (bindParams names .input) term)

def execute (ts : Bool) (bytes : Bytes) (inputs : Nat → Number) : Option Number := do
  let (names, term) ← parse ts bytes
  interpret (bindParams names inputs) term

theorem translation_correct (ts : Bool) (bytes : Bytes) (arity : Nat) (ir : Expr)
    (valid : translate ts bytes = some (arity, ir)) (inputs : Nat → Number) :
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
      rw [bindings, lowering_correct, lowered, valid.2]
      rfl

#print axioms translation_correct
end Parity.Source
