namespace Parity.Output

open Parity.NumberModel

def pack (negative : Bool) (exponent fraction : Nat) : BitVec 64 :=
  BitVec.ofNat 64 ((if negative then 2^63 else 0) + exponent * 2^52 + fraction)

def encode (word : BitVec 32) : BitVec 64 :=
  let n := word.toInt.natAbs
  if n = 0 then 0 else
    let k := n.log2
    pack (word.toInt < 0) (k + 1023) (n * 2^(52 - k) - 2^52)

def exactInt32 (word : BitVec 32) : Number → Prop
  | .finite sign sig exp =>
    sign = decide (word.toInt < 0) ∧
      if exp < 0 then sig = word.toInt.natAbs * 2^(-exp).toNat
      else sig * 2^exp.toNat = word.toInt.natAbs
  | _ => False

theorem ofInt32_exact (word : BitVec 32) : exactInt32 word (ofInt32 word) := by
  simp [exactInt32, ofInt32]

theorem decode_pack (sign : Bool) (e f : Nat) (lo : 0 < e) (hi : e < 2047) (frac : f < 2^52) :
    decode (pack sign e f) = .finite sign (2^52 + f) (Int.ofNat e - 1075) := by
  let bits := (pack sign e f).toNat
  have value : bits = (if sign then 2^63 else 0) + e * 2^52 + f := by
    unfold bits pack
    rw [BitVec.toNat_ofNat, Nat.mod_eq_of_lt (by split <;> omega)]
  have exp : bits / 2^52 % 2048 = e := by split at value <;> omega
  have fraction : bits % 2^52 = f := by split at value <;> omega
  have negative : (bits / 2^63 != 0) = sign := by
    cases sign <;> simp at value ⊢ <;> omega
  unfold decode
  dsimp only
  rw [show (pack sign e f).toNat = bits from rfl, exp, fraction, negative,
      ite_eq_right (by omega : e ≠ 2047), ite_eq_right (by omega : e ≠ 0)]

theorem normalized (n : Nat) (nz : n ≠ 0) (small : n < 2^32) :
    2^52 ≤ n * 2^(52 - n.log2) ∧ n * 2^(52 - n.log2) < 2^53 := by
  have k : n.log2 < 32 := (Nat.log2_lt nz).mpr small
  have lower := Nat.mul_le_mul_right (2^(52 - n.log2)) (Nat.log2_self_le nz)
  have upper := Nat.mul_lt_mul_of_pos_right Nat.lt_log2_self
    (Nat.pow_pos (n := 52 - n.log2) (by decide : 0 < 2)) (n := n)
  rw [← Nat.pow_add, show n.log2 + (52 - n.log2) = 52 by omega] at lower
  rw [← Nat.pow_add, show n.log2 + 1 + (52 - n.log2) = 53 by omega] at upper
  exact ⟨lower, upper⟩

theorem magnitude_bound (word : BitVec 32) : word.toInt.natAbs < 2^32 := by
  have lower := BitVec.le_toInt word
  have upper := BitVec.toInt_lt (x := word)
  simp only [show (32 : Nat) - 1 = 31 from rfl] at lower upper
  omega

theorem encode_exact (word : BitVec 32) : exactInt32 word (decode (encode word)) := by
  have small := magnitude_bound word
  unfold encode
  dsimp only
  split
  next h =>
    rw [show decode 0 = .finite false 0 (-1074) from rfl]
    refine ⟨by simp [show ¬word.toInt < 0 by omega], ?_⟩
    rw [ite_eq_left (by decide : (-1074 : Int) < 0), h, Nat.zero_mul]
  next nz =>
    have k : word.toInt.natAbs.log2 < 32 := (Nat.log2_lt nz).mpr small
    obtain ⟨lo, hi⟩ := normalized _ nz small
    rw [decode_pack _ _ _ (by omega) (by omega) (by omega)]
    simp only [Int.ofNat_eq_natCast, exactInt32]
    refine ⟨trivial, ?_⟩
    rw [ite_eq_left (by omega)]
    rw [show (-(((word.toInt.natAbs.log2 + 1023 : Nat) : Int) - 1075)).toNat =
      52 - word.toInt.natAbs.log2 by omega]
    omega

theorem exact_roundtrip (word : BitVec 32) (x : Number) (exact : exactInt32 word x) :
    toInt32 x = word := by
  cases x with
  | infinity | nan => contradiction
  | finite sign sig exp =>
    obtain ⟨rfl, magnitude⟩ := exact
    have recovers : toIntegerOrInfinity (.finite (word.toInt < 0) sig exp) = .finite word.toInt := by
      unfold toIntegerOrInfinity
      dsimp only
      split at magnitude
      next neg =>
        rw [ite_eq_left neg, magnitude, Nat.mul_div_cancel _ (Nat.pow_pos (by decide : 0 < 2)),
          signedMagnitude_ofInt]
      next pos =>
        rw [ite_eq_right pos, magnitude, signedMagnitude_ofInt]
    simp [toInt32, recovers, toFixedSizeInteger]

theorem shift_log2 (n shift : Nat) (nz : n ≠ 0) :
    (n * 2^shift).log2 = n.log2 + shift := by
  have positive : 0 < 2^shift := Nat.pow_pos (by decide)
  apply (Nat.log2_eq_iff (Nat.mul_ne_zero nz (Nat.ne_of_gt positive))).mpr
  rw [Nat.pow_add, show n.log2 + shift + 1 = n.log2 + 1 + shift by omega, Nat.pow_add 2 (n.log2 + 1)]
  exact ⟨Nat.mul_le_mul_right _ (Nat.log2_self_le nz),
    Nat.mul_lt_mul_of_pos_right Nat.lt_log2_self positive⟩

theorem unique_bits (word : BitVec 32) (bits : BitVec 64)
    (valid : exactInt32 word (decode bits)) : bits = encode word := by
  have range := bits.isLt
  unfold decode at valid
  dsimp only at valid
  split at valid
  · split at valid <;> contradiction
  split at valid
  next =>
    obtain ⟨sign, magnitude⟩ := valid
    rw [ite_eq_left (by decide : (-1074 : Int) < 0)] at magnitude
    have zero : word.toInt.natAbs = 0 := by
      have large : 2^52 ≤ 2^(-(-1074 : Int)).toNat := Nat.pow_le_pow_right (by decide) (by decide)
      by_cases nz : word.toInt.natAbs = 0
      · exact nz
      have := Nat.mul_le_mul_right (2^(-(-1074 : Int)).toNat) (show 1 ≤ word.toInt.natAbs by omega)
      rw [Nat.one_mul] at this
      omega
    rw [zero, Nat.zero_mul] at magnitude
    simp [show ¬word.toInt < 0 by omega] at sign
    unfold encode
    simp only [zero, ↓reduceIte]
    apply BitVec.eq_of_toNat_eq
    change bits.toNat = 0
    omega
  next =>
    obtain ⟨sign, magnitude⟩ := valid
    split at magnitude
    case isFalse =>
      have small := magnitude_bound word
      have large : 2^52 + bits.toNat % 2^52 ≤ word.toInt.natAbs := by
        rw [← magnitude]
        exact Nat.le_mul_of_pos_right _ (Nat.pow_pos (by decide))
      omega
    rename_i bound
    have nz : word.toInt.natAbs ≠ 0 := by
      intro h
      rw [h, Nat.zero_mul] at magnitude
      omega
    have leading := (Nat.log2_eq_iff (show 2^52 + bits.toNat % 2^52 ≠ 0 by omega) (k := 52)).mpr
      ⟨by omega, by omega⟩
    rw [magnitude, shift_log2 _ _ nz] at leading
    simp only [Int.ofNat_eq_natCast] at bound leading magnitude
    rw [show (-(((bits.toNat / 2^52 % 2048 : Nat) : Int) - 1075)).toNat =
        52 - word.toInt.natAbs.log2 by omega] at magnitude
    unfold encode
    simp only [nz, ↓reduceIte]
    apply BitVec.eq_of_toNat_eq
    unfold pack
    rw [BitVec.toNat_ofNat, ← sign]
    split <;> rename_i h <;> simp at h <;> omega

theorem canonical (word : BitVec 32) :
    exactInt32 word (ofInt32 word) ∧
      (∀ bits, exactInt32 word (decode bits) ↔ bits = encode word) ∧
      toInt32 (decode (encode word)) = word := by
  refine ⟨ofInt32_exact word, fun bits => ⟨unique_bits word bits, ?_⟩,
    exact_roundtrip word _ (encode_exact word)⟩
  intro h
  rw [h]
  exact encode_exact word

#print axioms encode_exact
#print axioms exact_roundtrip
#print axioms unique_bits
end Parity.Output
