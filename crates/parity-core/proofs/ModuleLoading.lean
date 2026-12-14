namespace Parity.ModuleLoading

structure Request where
  referrer : Nat
  specifier : Nat
  deriving DecidableEq

inductive Outcome where
  | linked
  | denied
  deriving DecidableEq

def load (blocked : Request) : List Request → Outcome
  | [] => .linked
  | h :: t => if h = blocked then .denied else load blocked t

theorem succeeds (key : Request) (requests : List Request) :
    load key requests = .linked ↔ key ∉ requests := by
  induction requests with
  | nil => exact ⟨(fun _ h => nomatch h), fun _ => rfl⟩
  | cons h t ih =>
    rw [load]
    by_cases matchKey : h = key
    · rw [ite_eq_left matchKey]
      subst h
      exact ⟨(fun eq => nomatch eq), fun n => False.elim (n (List.Mem.head _))⟩
    · rw [ite_eq_right matchKey]
      constructor
      · intro absent member
        cases member with
        | head => exact matchKey rfl
        | tail _ m => exact (ih.mp absent) m
      · exact fun n => ih.mpr (fun m => n (List.Mem.tail _ m))

theorem rejects (key : Request) (requests : List Request) (member : key ∈ requests) :
    load key requests = .denied := by
  cases eq : load key requests with
  | linked => exact False.elim ((succeeds key requests).mp eq member)
  | denied => rfl

theorem sameOutcome (key : Request) (a b : List Request)
    (agree : key ∈ a ↔ key ∈ b) : load key a = load key b := by
  cases left : load key a with
  | linked => exact ((succeeds key b).mpr (fun h => (succeeds key a).mp left (agree.mpr h))).symm
  | denied =>
    cases right : load key b with
    | denied => rfl
    | linked =>
      have ok := (succeeds key a).mpr (fun h => (succeeds key b).mp right (agree.mp h))
      rw [left] at ok
      nomatch ok

theorem distinguished (key : Request) (a b : List Request)
    (absent : key ∉ a) (added : key ∈ b) : load key a ≠ load key b := by
  rw [(succeeds key a).mpr absent, rejects key b added]
  intro h
  nomatch h

#print axioms succeeds
#print axioms rejects
#print axioms sameOutcome
#print axioms distinguished

end Parity.ModuleLoading
