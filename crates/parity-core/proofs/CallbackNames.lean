namespace Parity.CallbackNames

abbrev NameUnits := List Nat

inductive Descriptor where
  | missing
  | accessor
  | named (name : NameUnits)

inductive Response where
  | forward
  | token (side : Bool)

def inspectName (a b : NameUnits) (descriptor : Descriptor) : Response :=
  match descriptor with
  | .missing => .forward
  | .accessor => .forward
  | .named n =>
    match decEq n a with
    | .isTrue _ => .token false
    | .isFalse _ =>
      match decEq n b with
      | .isTrue _ => .token true
      | .isFalse _ => .forward

theorem ignoresAccessors (a b : NameUnits) :
    inspectName a b .accessor = .forward := rfl

theorem selected (a b : NameUnits) (different : a ≠ b) :
    inspectName a b (.named a) = .token false ∧
    inspectName a b (.named b) = .token true := by
  constructor
  · unfold inspectName
    dsimp only
    cases decEq a a with
    | isTrue => rfl
    | isFalse no => exact False.elim (no rfl)
  · unfold inspectName
    dsimp only
    cases decEq b a with
    | isTrue eq => exact False.elim (different eq.symm)
    | isFalse =>
      cases decEq b b with
      | isTrue => rfl
      | isFalse no => exact False.elim (no rfl)

theorem identifies (a b : NameUnits) (descriptor : Descriptor) (side : Bool)
    (sent : inspectName a b descriptor = .token side) :
    descriptor = .named (if side then b else a) := by
  cases descriptor with
  | missing => cases sent
  | accessor => cases sent
  | named n =>
    unfold inspectName at sent
    dsimp only at sent
    cases eq : decEq n a with
    | isTrue yes =>
      rw [eq] at sent
      cases sent
      exact congrArg Descriptor.named yes
    | isFalse =>
      rw [eq] at sent
      dsimp only at sent
      cases eq : decEq n b with
      | isTrue yes =>
        rw [eq] at sent
        cases sent
        exact congrArg Descriptor.named yes
      | isFalse =>
        rw [eq] at sent
        cases sent

structure Observation where
  descriptor : Descriptor
  matchingCalls : Nat
  escaped : Option Bool

def accepts (a b : NameUnits) (o : Observation) (side : Bool) : Prop :=
  o.matchingCalls = 1 ∧ inspectName a b o.descriptor = .token side ∧ o.escaped = some side

theorem crossed (a b : NameUnits) (different : a ≠ b)
    (runs : Bool → Bool → Bool → Observation)
    (confirmed : ∀ graph audit side, accepts a b (runs graph audit side) side)
    (g t : Bool) :
    (runs g t false).descriptor ≠ (runs g t true).descriptor ∧
    (runs g t false).escaped ≠ (runs g t true).escaped ∧
    ∀ side, (runs g t side).escaped = (runs false false side).escaped := by
  have left := confirmed g t false
  have right := confirmed g t true
  constructor
  · intro eq
    have same := (identifies _ _ _ _ left.2.1).symm.trans (eq.trans (identifies _ _ _ _ right.2.1))
    exact different (Descriptor.named.inj same)
  constructor
  · intro eq
    have same := left.2.2.symm.trans (eq.trans right.2.2)
    cases same
  · exact fun side => (confirmed g t side).2.2.trans (confirmed false false side).2.2.symm

#print axioms ignoresAccessors
#print axioms selected
#print axioms identifies
#print axioms crossed
end Parity.CallbackNames
