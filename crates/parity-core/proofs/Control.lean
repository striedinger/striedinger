namespace Parity.Control
open DataProps

abbrev Key := Nat
local instance : BEq Key := ⟨fun a b => decide (a = b)⟩

def events : List Key :=
  [0, 1, 2, 3]

variable {Value : Type}

def bindings (fields : List Key) : List (Binding Key Value) :=
  fields.map fun key => ⟨key, none⟩

def safe (fields : List Key) : List Key → Bool
  | [] => true
  | k :: ks => (fields.contains k || !(events.contains k)) && safe fields ks

theorem checkedKey (fields supplied : List Key) (check : safe fields supplied = true)
    (k : Key) (member : k ∈ supplied) :
    (fields.contains k || !(events.contains k)) = true := by
  induction member with
  | head tail =>
    change ((_ || _) && safe fields tail) = true at check
    cases h : (fields.contains k || !(events.contains k)) with
    | true => rfl
    | false => rw [h] at check; contradiction
  | @tail j tail _ ih =>
    change ((fields.contains j || !(events.contains j)) && safe fields tail) = true at check
    cases h : (fields.contains j || !(events.contains j)) <;> rw [h] at check
    · contradiction
    · exact ih check

theorem protectedSpread (fields supplied : List Key) (check : safe fields supplied = true)
    (entries : List (Key × Value)) (keys : ∀ e ∈ entries, e.1 ∈ supplied) :
    ((entries.filter fun p => !(fields.contains p.1)).all fun p => !(events.contains p.1)) = true := by
  induction entries with
  | nil => rfl
  | cons e tail ih =>
    have ht := ih fun j h => keys j (.tail e h)
    have ok := checkedKey fields supplied check e.1 (keys e (.head _))
    rw [List.filter.eq_2]
    cases hk : fields.contains e.1 with
    | true => exact ht
    | false =>
      rw [hk] at ok
      change (!(events.contains e.1) && _) = true
      rw [ht]
      cases he : events.contains e.1 with
      | false => rfl
      | true => rw [he] at ok; contradiction

def Agreement (fields supplied : List Key) : Prop :=
  ∀ {V R : Type} (p : Props Key V), (∀ e ∈ p.enumerable, e.1 ∈ supplied) →
    ∀ (children : List (Option V) → Option (List (Key × V)) → R),
    observe true p (bindings fields) true children =
    observe false p (bindings fields) true children ∧
    (((rest p (bindings fields) true).getD []).all fun p => !(events.contains p.1)) = true

theorem verify (fields supplied : List Key) (check : safe fields supplied = true) :
    Agreement fields supplied := by
  intro V R p keys children
  refine ⟨relocation p _ true children, ?_⟩
  have same : (bindings (Value := V) fields).map Binding.key = fields := by
    clear check
    induction fields with
    | nil => rfl
    | cons key tail ih =>
      change key :: (bindings (Value := V) tail).map Binding.key = _
      rw [ih]
  unfold rest
  rw [same]
  exact protectedSpread fields supplied check p.enumerable keys

#print axioms verify
end Parity.Control
