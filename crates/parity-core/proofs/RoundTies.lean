import Init.Data.BitVec.Lemmas
import Lean.Elab.Tactic.Omega

namespace Parity.Round

def half (e : BitVec 11) (m : BitVec 53) : Prop :=
  1022 ≤ e.toNat ∧ e.toNat ≤ 1074 ∧
  m.toNat % 2 ^ (1075 - e.toNat) = 2 ^ (1074 - e.toNat)

def detects (e : BitVec 11) (m : BitVec 53) : Prop :=
  m <<< (e - 1022#11).toNat = 4503599627370496#53

private theorem shifted (m s : Nat) (h : s ≤ 52) :
    m * 2 ^ s % 2 ^ 53 = 2 ^ 52 ↔ m % 2 ^ (53 - s) = 2 ^ (52 - s) := by
  have pow (k : Nat) (le : s ≤ k) : 2 ^ k = 2 ^ (k - s) * 2 ^ s := by
    rw [← Nat.pow_add, Nat.sub_add_cancel le]
  rw [pow 53 (by omega), pow 52 h, Nat.mul_mod_mul_right]
  exact ⟨Nat.mul_right_cancel (Nat.two_pow_pos _), fun eq => congrArg (· * 2 ^ s) eq⟩

theorem exactTie (e : BitVec 11) (m : BitVec 53) : detects e m ↔ half e m := by
  have bound : e.toNat < 2048 := e.isLt
  let s := (e - 1022#11).toNat
  have sub : s = (1026 + e.toNat) % 2048 := BitVec.toNat_sub _ _
  have bit : detects e m ↔ m.toNat * 2 ^ s % 2 ^ 53 = 2 ^ 52 := by
    unfold detects
    constructor
    · intro eq
      have h := congrArg BitVec.toNat eq
      rw [BitVec.toNat_shiftLeft, Nat.shiftLeft_eq] at h
      exact h
    · intro eq
      apply BitVec.eq_of_toNat_eq
      rw [BitVec.toNat_shiftLeft, Nat.shiftLeft_eq]
      exact eq
  rw [bit]
  unfold half
  by_cases small : s ≤ 52
  · have lo : 1022 ≤ e.toNat := by omega
    have hi : e.toNat ≤ 1074 := by omega
    rw [shifted _ _ small, show 53 - s = 1075 - e.toNat by omega,
        show 52 - s = 1074 - e.toNat by omega]
    exact ⟨fun h => ⟨lo, hi, h⟩, fun h => h.2.2⟩
  · have pow : 2 ^ s = 2 ^ (s - 53) * 2 ^ 53 := by
      rw [← Nat.pow_add, Nat.sub_add_cancel (by omega)]
    rw [pow, ← Nat.mul_assoc, Nat.mul_mod_left]
    omega

#print axioms exactTie
end Parity.Round
