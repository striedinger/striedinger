namespace Parity.CaptureProjection

abbrev Text := List (BitVec 16)
abbrev Capture := Option Text
abbrev Result := Option (List Capture)

def entry : List Capture → Nat → Option Capture
  | [], _ => none
  | v :: _, 0 => some v
  | _ :: rest, k + 1 => entry rest k

def read (m : Result) (k : Nat) (inherited : Capture) : Capture :=
  match m with
  | none => none
  | some fields => (entry fields k).getD inherited

def observe (fallback : Text) (value : Capture) : Text :=
  value.getD fallback

def project (m : Result) (k : Nat) : Option Capture :=
  match m with
  | none => some none
  | some fields => entry fields k

theorem checked (m : Result) (k : Nat) (v inherited : Capture)
    (accepted : project m k = some v) : read m k inherited = v := by
  cases m with
  | none => exact congrArg (fun o : Option Capture => o.getD inherited) accepted
  | some _ => exact congrArg (fun o : Option Capture => o.getD inherited) accepted

theorem own (fields : List Capture) (k : Nat) (v i j : Capture)
    (found : (entry fields k) = some v) :
    read (some fields) k i = v ∧ read (some fields) k j = v := by
  exact ⟨congrArg (fun o : Option Capture => o.getD i) found,
    congrArg (fun o : Option Capture => o.getD j) found⟩

theorem missing (fields : List Capture) (k : Nat) (i : Capture)
    (absent : (entry fields k) = none) : read (some fields) k i = i := by
  exact congrArg (fun o : Option Capture => o.getD i) absent

theorem coalesced (d : Text) (x y : Capture) :
    observe d x = observe d y ↔
    x = y ∨ (x = none ∧ y = some d) ∨ (x = some d ∧ y = none) := by
  cases x with
  | none =>
    cases y with
    | none => exact ⟨fun _ => .inl rfl, fun _ => rfl⟩
    | some b =>
      constructor
      · exact fun h => .inr (.inl ⟨rfl, congrArg some (Eq.symm (show d = b from h))⟩)
      · intro h
        rcases h with h | ⟨_,h⟩ | ⟨h,_⟩
        · contradiction
        · cases h
          rfl
        · contradiction
  | some a =>
    cases y with
    | none =>
      constructor
      · exact fun h => .inr (.inr ⟨congrArg some (show a = d from h), rfl⟩)
      · intro h
        rcases h with h | ⟨h,_⟩ | ⟨h,_⟩
        · contradiction
        · contradiction
        · cases h
          rfl
    | some b =>
      constructor
      · exact fun h => .inl (congrArg some (show a = b from h))
      · intro h
        rcases h with h | ⟨h,_⟩ | ⟨_,h⟩
        · cases h
          rfl
        · contradiction
        · contradiction

#print axioms checked
#print axioms own
#print axioms missing
#print axioms coalesced
end Parity.CaptureProjection
