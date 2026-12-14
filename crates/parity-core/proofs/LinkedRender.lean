namespace Parity.LinkedRender

inductive Outcome where
  | blocked
  | html (bytes : List Nat)

structure Runs where
  forwardLeft : Outcome
  forwardRight : Outcome
  auditedRight : Outcome
  auditedLeft : Outcome

def confirms (r : Runs) (a b : List Nat) : Prop :=
  r.forwardLeft = .html a ∧ r.forwardRight = .html b ∧
  r.auditedRight = .html b ∧ r.auditedLeft = .html a

def distinguishes (r : Runs) : Prop :=
  r.forwardLeft ≠ r.forwardRight ∧ r.auditedRight ≠ r.auditedLeft

theorem sameProviders (r : Runs) (a b : List Nat)
    (successful : confirms r a b) (difference : a ≠ b) :
    distinguishes r := by
  obtain ⟨l, h, h', l'⟩ := successful
  constructor
  · intro eq
    exact difference (Outcome.html.inj (l.symm.trans (eq.trans h)))
  · intro eq
    exact difference (Outcome.html.inj (l'.symm.trans (eq.symm.trans h')))

theorem crossed (x y : Runs) (a b : List Nat)
    (first : confirms x a b) (second : confirms y a b)
    (difference : a ≠ b) :
    distinguishes x ∧ distinguishes y ∧
    x.forwardLeft = y.forwardLeft ∧ x.forwardRight = y.forwardRight := by
  exact ⟨sameProviders x a b first difference, sameProviders y a b second difference,
         first.1.trans second.1.symm, first.2.1.trans second.2.1.symm⟩

theorem providerOnly (r : Runs) (a b : List Nat)
    (h : r.forwardLeft = r.forwardRight) (different : a ≠ b) :
    ¬ confirms r a b := by
  intro observed
  exact (sameProviders r a b observed different).1 h

theorem failedAudit (r : Runs) (a b : List Nat) (h : r.auditedRight = .blocked) :
    ¬ confirms r a b := by
  intro observed
  cases h.symm.trans observed.2.2.1

#print axioms sameProviders
#print axioms crossed
#print axioms providerOnly
#print axioms failedAudit
end Parity.LinkedRender
