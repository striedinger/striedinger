namespace Parity.Guarded

open Parity.Source
open Parity.NumberModel (Number)

structure Choice (α : Type) where
  negated : Bool
  yes : α
  no : α

abbrev Expr := Choice NumberModel.Expr

def parse (ts : Bool) (bytes : Bytes) : Option (List Identifier × Choice Term) := do
  let (keyword, rest) ← word bytes
  guard (keyword == kwConst)
  let (_, rest) ← word rest
  let 61 :: init := skip rest | none
  let 40 :: start := skip init | none
  let (flag, rest) ← word start
  let tail ← match skip rest with
    | 58 :: more => do
      guard ts
      let (name, tail) ← word more
      guard (name == [98,111,111,108,101,97,110])
      pure tail
    | _ => pure rest
  let 44 :: rest := skip tail | none
  let (_ :: numbers, rest) ← parameters 3 ts rest [flag] | none
  let 61 :: 62 :: body := (← annotation ts rest).dropWhile horizontal | none
  let (negated, test) := match skip body with
    | 33 :: more => (true, more)
    | other => (false, other)
  let (name, middle) ← word test
  guard (name == flag)
  let 63 :: first := skip middle | none
  let (yes, rest) ← expression 128 1 first
  let 58 :: second := skip rest | none
  let (no, last) ← expression 128 1 second
  guard ((skip (optionalSemi last)).isEmpty)
  return (numbers, ⟨negated, yes, no⟩)

def translate (ts : Bool) (bytes : Bytes) : Option (Nat × Expr) := do
  let (names, term) ← parse ts bytes
  let env := bindParams names (fun i => NumberModel.Expr.input (i + 1))
  return (names.length + 1, ⟨term.negated, ← lower env term.yes, ← lower env term.no⟩)

def execute (ts : Bool) (bytes : Bytes) (flag : Bool) (inputs : Nat → Number) : Option Number := do
  let (names, term) ← parse ts bytes
  let env := bindParams names (fun i => inputs (i + 1))
  if (if term.negated then !flag else flag) then interpret env term.yes else interpret env term.no

def evaluate (flag : Bool) (inputs : Nat → Number) (ir : Expr) : Number :=
  if flag != ir.negated then NumberModel.evaluate inputs ir.yes else NumberModel.evaluate inputs ir.no

theorem translation_correct (ts : Bool) (bytes : Bytes) (arity : Nat) (ir : Expr)
    (valid : translate ts bytes = some (arity, ir)) (flag : Bool) (inputs : Nat → Number) :
    execute ts bytes flag inputs = some (evaluate flag inputs ir) := by
  unfold translate at valid
  unfold execute
  cases parsed : parse ts bytes with
  | none => simp [parsed] at valid
  | some program =>
    obtain ⟨names, negated, yes, no⟩ := program
    let env := bindParams names (fun i => NumberModel.Expr.input (i + 1))
    have bindings : bindParams names (fun i => inputs (i + 1)) =
        mapEnv (NumberModel.evaluate inputs) env := by
      funext key
      unfold mapEnv env bindParams
      cases names.idxOf? key <;> rfl
    cases hy : lower env yes <;> cases hn : lower env no <;>
      unfold env at hy hn bindings <;> simp [parsed, hy, hn] at valid
    rw [← valid.2]
    cases flag <;> cases negated <;>
      simp [bindings, lowering_correct, hy, hn, evaluate]

def swap (ir : Expr) : Expr := ⟨!ir.negated, ir.no, ir.yes⟩

theorem swap_correct (ir : Expr) (flag : Bool) (inputs : Nat → Number) :
    evaluate flag inputs ir = evaluate flag inputs (swap ir) := by
  obtain ⟨negated, yes, no⟩ := ir
  cases negated <;> cases flag <;> rfl

#print axioms swap_correct
#print axioms translation_correct
end Parity.Guarded
