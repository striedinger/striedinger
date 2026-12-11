import Init.Data.BitVec.Lemmas
import Lean.Elab.Tactic.Omega

namespace Parity.NumberModel

def ecma262Revision : String := "7cff4afe1dd8ee44d877de8dd7e6853f71cf1fd1"

inductive Number where
  | finite (negative : Bool) (significand : Nat) (exponent : Int)
  | infinity (negative : Bool)
  | nan
  deriving Repr, DecidableEq

def decode (bits : BitVec 64) : Number :=
  let negative := bits.toNat / 2 ^ 63 != 0
  let exponent := bits.toNat / 2 ^ 52 % 2048
  let fraction := bits.toNat % 2 ^ 52
  if exponent = 2047 then
    if fraction = 0 then .infinity negative else .nan
  else if exponent = 0 then
    .finite negative fraction (-1074)
  else
    .finite negative (2 ^ 52 + fraction) (Int.ofNat exponent - 1075)

def signedMagnitude (negative : Bool) (magnitude : Nat) : Int :=
  if negative then -Int.ofNat magnitude else Int.ofNat magnitude

inductive IntegerOrInfinity where
  | finite (integer : Int)
  | infinity (negative : Bool)
  deriving Repr, DecidableEq

def toIntegerOrInfinity (number : Number) : IntegerOrInfinity :=
  match number with
  | .finite negative significand exponent =>
    let magnitude := if exponent < 0 then significand / 2 ^ (-exponent).toNat
      else significand * 2 ^ exponent.toNat
    .finite (signedMagnitude negative magnitude)
  | .infinity negative => .infinity negative
  | .nan => .finite 0

def toFixedSizeInteger (value : IntegerOrInfinity) (signed : Bool)
    (width : Nat) (_positive : 0 < width) : Int :=
  match value with
  | .infinity _ => 0
  | .finite integer =>
    if signed then (BitVec.ofInt width integer).toInt
    else Int.ofNat (BitVec.ofInt width integer).toNat

def toInt32 (number : Number) : BitVec 32 :=
  BitVec.ofInt 32 (toFixedSizeInteger (toIntegerOrInfinity number) true 32 (by decide))

def ofInt32 (word : BitVec 32) : Number :=
  .finite (word.toInt < 0) word.toInt.natAbs 0

theorem signedMagnitude_ofInt (integer : Int) :
    signedMagnitude (integer < 0) integer.natAbs = integer := by
  cases integer <;> simp [signedMagnitude] <;> omega

theorem toIntegerOrInfinity_ofInt32 (word : BitVec 32) :
    toIntegerOrInfinity (ofInt32 word) = .finite word.toInt := by
  simp [toIntegerOrInfinity, ofInt32, signedMagnitude_ofInt]

theorem toInt32_ofInt32 (word : BitVec 32) : toInt32 (ofInt32 word) = word := by
  simp [toInt32, toFixedSizeInteger, toIntegerOrInfinity_ofInt32]

def representable (number : Number) : Prop :=
  match number with
  | .finite _ significand exponent => significand < 2 ^ 53 ∧ -1074 ≤ exponent ∧ exponent ≤ 971
  | .infinity _ | .nan => True

theorem ofInt32_representable (word : BitVec 32) : representable (ofInt32 word) := by
  have lower := BitVec.le_toInt word
  have upper := BitVec.toInt_lt (x := word)
  simp only [show (32 : Nat) - 1 = 31 from rfl] at lower upper
  simp only [representable, ofInt32]
  omega

inductive Expr where
  | input (index : Nat)
  | and (left right : Expr)
  | or (left right : Expr)
  | xor (left right : Expr)
  | not (operand : Expr)
  deriving Repr, DecidableEq

def evaluate (inputs : Nat → Number) : Expr → Number
  | .input index => inputs index
  | .and left right => ofInt32 (toInt32 (evaluate inputs left) &&& toInt32 (evaluate inputs right))
  | .or left right => ofInt32 (toInt32 (evaluate inputs left) ||| toInt32 (evaluate inputs right))
  | .xor left right => ofInt32 (toInt32 (evaluate inputs left) ^^^ toInt32 (evaluate inputs right))
  | .not operand => ofInt32 (~~~toInt32 (evaluate inputs operand))

theorem word_union (left right : BitVec 32) :
    (left &&& right) ||| (left ^^^ right) = left ||| right := by
  apply BitVec.eq_of_getLsbD_eq
  intro index bound
  simp only [BitVec.getLsbD_or, BitVec.getLsbD_and, BitVec.getLsbD_xor]
  cases left.getLsbD index <;> cases right.getLsbD index <;> rfl

theorem bitwise_union (left right : Expr) (inputs : Nat → Number) :
    evaluate inputs (.or (.and left right) (.xor left right)) =
      evaluate inputs (.or left right) := by
  simp only [evaluate, toInt32_ofInt32, word_union]

#print axioms toInt32_ofInt32
#print axioms ofInt32_representable
#print axioms bitwise_union
end Parity.NumberModel

namespace Parity.NumberModel

theorem bitwise_union_binary64 (left right : Expr) (inputs : Nat → BitVec 64) :
    evaluate (fun index => decode (inputs index)) (.or (.and left right) (.xor left right)) =
      evaluate (fun index => decode (inputs index)) (.or left right) :=
  bitwise_union left right _

#print axioms bitwise_union_binary64
end Parity.NumberModel

namespace Parity.NumberModel

theorem decode_representable (bits : BitVec 64) : representable (decode bits) := by
  have exponent_bound := Nat.mod_lt (bits.toNat / 2 ^ 52) (by decide : 0 < 2048)
  have fraction_bound := Nat.mod_lt bits.toNat (by decide : 0 < 2 ^ 52)
  unfold decode
  dsimp only
  split
  · split <;> trivial
  · split
    · simp only [representable]
      omega
    · simp only [representable, Int.ofNat_eq_natCast]
      omega

#print axioms decode_representable
end Parity.NumberModel

namespace Parity.NumberModel

theorem toIntegerOrInfinity_nan : toIntegerOrInfinity .nan = .finite 0 := rfl

theorem toIntegerOrInfinity_infinity (negative : Bool) :
    toIntegerOrInfinity (.infinity negative) = .infinity negative := rfl

theorem toFixedSizeInteger_infinity (negative signed : Bool) (width : Nat) (positive : 0 < width) :
    toFixedSizeInteger (.infinity negative) signed width positive = 0 := rfl

theorem toIntegerOrInfinity_zero (negative : Bool) (exponent : Int) :
    toIntegerOrInfinity (.finite negative 0 exponent) = .finite 0 := by
  simp [toIntegerOrInfinity, signedMagnitude]

#print axioms toIntegerOrInfinity_nan
#print axioms toIntegerOrInfinity_infinity
#print axioms toFixedSizeInteger_infinity
#print axioms toIntegerOrInfinity_zero
end Parity.NumberModel
