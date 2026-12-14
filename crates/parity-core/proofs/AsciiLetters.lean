import Std

namespace Parity.AsciiLetters

def upper (n : Nat) : Nat :=
  if 97 ≤ n ∧ n ≤ 122 then n - 32 else n

def legacy (n : Nat) : Bool :=
  decide (n < 128 ∧ 65 ≤ upper n ∧ upper n ≤ 90)

def explicitRange (n : Nat) : Bool :=
  decide ((65 ≤ n ∧ n ≤ 90) ∨ (97 ≤ n ∧ n ≤ 122))

theorem sameLetter (n : Nat) : legacy n = explicitRange n := by
  unfold legacy explicitRange upper
  split <;> simp only [decide_eq_decide] <;> omega

abbrev Trace := List (Nat × Nat)

def visit (test : Nat → Bool) (offset n : Nat) (tail : Trace) : Trace :=
  if test n then (offset, n) :: tail else tail

def units : List Nat → Nat → Trace
  | [], _ => []
  | n :: ns, offset => visit legacy offset n (units ns (offset + 1))

def unicode : List Nat → Nat → Trace
  | [], _ => []
  | [n], offset => visit explicitRange offset n []
  | n :: m :: ns, offset =>
    if 0xd800 ≤ n ∧ n ≤ 0xdbff ∧ 0xdc00 ≤ m ∧ m ≤ 0xdfff then
      unicode ns (offset + 2)
    else
      visit explicitRange offset n (unicode (m :: ns) (offset + 1))

theorem skip (offset n : Nat) (rest : Trace) (h : 128 ≤ n) :
    visit legacy offset n rest = rest := by
  simp [visit, legacy, Nat.not_lt.mpr h]

theorem sameTrace (input : List Nat) (offset : Nat) :
    units input offset = unicode input offset := by
  induction input, offset using unicode.induct with
  | case1 => rfl
  | case2 n offset => simp [unicode, units, visit, sameLetter]
  | case3 n m ns offset h ih =>
    rw [unicode, ite_eq_left h, units, units, skip offset n _ (by omega),
        skip (offset + 1) m _ (by omega)]
    exact ih
  | case4 n m ns offset h ih =>
    rw [unicode, ite_eq_right h, units, ih]
    simp [visit, sameLetter]

#print axioms sameTrace
end Parity.AsciiLetters
