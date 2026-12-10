import Std

namespace Parity

def original (a b : BitVec 32) : BitVec 32 := (a &&& b) ||| (a ^^^ b)
def candidate (a b : BitVec 32) : BitVec 32 := a ||| b

theorem bitwise_equivalence (a b : BitVec 32) : original a b = candidate a b := by
  unfold original candidate
  apply BitVec.eq_of_getLsbD_eq
  intro i hi
  simp only [BitVec.getLsbD_or, BitVec.getLsbD_and, BitVec.getLsbD_xor]
  cases a.getLsbD i <;> cases b.getLsbD i <;> rfl

#print axioms bitwise_equivalence
end Parity
