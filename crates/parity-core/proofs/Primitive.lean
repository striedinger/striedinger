namespace Parity.Primitive

open Parity.Source
open Parity.NumberModel (Number Expr toInt32 ofInt32)

inductive Value where
  | number (value : Number)
  | boolean (value : Bool)
  | null
  | undefined

def numeric : Value → Number
  | .number x => x
  | .boolean true => .finite false 1 0
  | .boolean false | .null => .finite false 0 0
  | .undefined => .nan

def truth : Value → Bool
  | .boolean b => b
  | .number (.infinity _) => true
  | .number (.finite _ magnitude _) => magnitude != 0
  | .number .nan | .null | .undefined => false

def evaluate (inputs : Nat → Value) (ir : Expr) : Value :=
  match ir with
  | .input i => inputs i
  | _ => .number (NumberModel.evaluate (fun i => numeric (inputs i)) ir)

theorem numeric_evaluate (inputs : Nat → Value) (ir : Expr) :
    numeric (evaluate inputs ir) = NumberModel.evaluate (fun i => numeric (inputs i)) ir := by
  cases ir <;> rfl

def interpret (env : Env Value) : Term → Option Value
  | .ref name => env name
  | .complement a => return .number (ofInt32 (~~~toInt32 (numeric (← interpret env a))))
  | .intersection a b => return .number (ofInt32 (toInt32 (numeric (← interpret env a)) &&&
      toInt32 (numeric (← interpret env b))))
  | .symmetricDifference a b => return .number (ofInt32 (toInt32 (numeric (← interpret env a)) ^^^
      toInt32 (numeric (← interpret env b))))
  | .union a b => return .number (ofInt32 (toInt32 (numeric (← interpret env a)) |||
      toInt32 (numeric (← interpret env b))))
  | .localDef name value body => do
    let v ← interpret env value
    interpret (extend env name v) body

theorem lowering_correct (inputs : Nat → Value) (env : Env Expr) (term : Term) :
    interpret (mapEnv (evaluate inputs) env) term = (lower env term).map (evaluate inputs) := by
  induction term generalizing env with
  | ref => rfl
  | complement a ih =>
    simp only [interpret, lower, ih]
    cases lower env a <;> simp [numeric_evaluate] <;> rfl
  | intersection a b ha hb | symmetricDifference a b ha hb | union a b ha hb =>
    simp only [interpret, lower, ha, hb]
    cases lower env a <;> cases lower env b <;> simp [numeric_evaluate] <;> rfl
  | localDef name value body hv hb =>
    simp only [interpret, lower, hv]
    cases lower env value with
    | none => rfl
    | some e =>
      have h := hb (extend env name e)
      rw [map_extend] at h
      exact h

theorem bindings (names : List Identifier) (inputs : Nat → Value) (index : Nat → Nat) :
    bindParams names (fun i => inputs (index i)) =
    mapEnv (evaluate inputs) (bindParams names (fun i => .input (index i))) := by
  funext key
  unfold mapEnv bindParams
  cases names.idxOf? key <;> rfl

def execute (ts : Bool) (bytes : Bytes) (inputs : Nat → Value) : Option Value := do
  let (names, term) ← parse ts bytes
  interpret (bindParams names inputs) term

theorem translation_correct (ts : Bool) (bytes : Bytes) (arity : Nat) (ir : Expr)
    (valid : translate ts bytes = some (arity, ir)) (inputs : Nat → Value) :
    execute ts bytes inputs = some (evaluate inputs ir) := by
  unfold translate at valid
  unfold execute
  cases parsed : parse ts bytes with
  | none => simp [parsed] at valid
  | some program =>
    obtain ⟨names, term⟩ := program
    cases lowered : lower (bindParams names .input) term with
    | none => simp [parsed, lowered] at valid
    | some result =>
      simp [parsed, lowered] at valid
      change interpret (bindParams names inputs) term = _
      have h : bindParams names inputs = mapEnv (evaluate inputs) (bindParams names .input) :=
        bindings names inputs id
      rw [h, lowering_correct, lowered, valid.2]
      rfl

def executeGuarded (ts : Bool) (bytes : Bytes) (inputs : Nat → Value) : Option Value := do
  let (names, term) ← Guarded.parse ts bytes
  let env := bindParams names (fun i => inputs (i + 1))
  let flag := truth (inputs 0)
  if (if term.negated then !flag else flag) then interpret env term.yes else interpret env term.no

def select (inputs : Nat → Value) (ir : Guarded.Expr) : Value :=
  if truth (inputs 0) != ir.negated then evaluate inputs ir.yes else evaluate inputs ir.no

theorem guarded_correct (ts : Bool) (bytes : Bytes) (arity : Nat) (ir : Guarded.Expr)
    (valid : Guarded.translate ts bytes = some (arity, ir)) (inputs : Nat → Value) :
    executeGuarded ts bytes inputs = some (select inputs ir) := by
  unfold Guarded.translate at valid
  unfold executeGuarded
  cases parsed : Guarded.parse ts bytes with
  | none => simp [parsed] at valid
  | some program =>
    obtain ⟨names, negated, yes, no⟩ := program
    let env := bindParams names (fun i => Expr.input (i + 1))
    have h := bindings names inputs (fun i => i + 1)
    cases hy : lower env yes <;> cases hn : lower env no <;>
      unfold env at hy hn <;> simp [parsed, hy, hn] at valid
    rw [← valid.2]
    cases flag : truth (inputs 0) <;> cases negated <;>
      simp [h, lowering_correct, hy, hn, select, flag]

theorem swap_correct (ir : Guarded.Expr) (inputs : Nat → Value) :
    select inputs ir = select inputs (Guarded.swap ir) := by
  obtain ⟨negated, yes, no⟩ := ir
  cases flag : truth (inputs 0) <;> cases negated <;> simp [select, Guarded.swap, flag]

#print axioms lowering_correct
#print axioms translation_correct
#print axioms guarded_correct
#print axioms swap_correct
end Parity.Primitive
