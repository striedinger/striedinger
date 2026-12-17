namespace Parity.PropLinks.Captures

abbrev Origin := Nat × Nat × Nat × Nat

structure Layout where
  caller : Nat
  locals : List (Nat × Origin)
  functions : List Declaration

structure Graph where
  caller : Nat
  origins : List Origin
  functions : List Declaration

def unique {α : Type} [BEq α] : List α → Bool
  | [] => true
  | a :: rest => !rest.contains a && unique rest

def relocate (slots : List Nat) (info : Declaration) : Option Declaration :=
  let captures := info.captures
  if unique (captures.map Prod.fst) && captures.all (fun p => match p.2 with
      | .cell i => slots.contains i
      | .moduleCell _ _ | .globalName | .imported _ _ => true) then
    some { info with captures := captures.map fun (name, target) =>
      (name, match target with
      | .cell i => .cell (Init.locate slots i)
      | .imported a b => .imported a b
      | .moduleCell code offset => .moduleCell code offset
      | .globalName => .globalName) }
  else none

def compile (layout : Layout) : Option Graph :=
  let slots := layout.locals.map Prod.fst
  let origins := layout.locals.map Prod.snd
  if unique slots && unique origins && !layout.functions.isEmpty &&
      unique (layout.functions.map Declaration.name) then
    (layout.functions.mapM (relocate slots)).map (fun fs => ⟨layout.caller, origins, fs⟩)
  else none

def allocate {S V : Type} (declare : S → Declaration → S × V)
    (s : S) : List Declaration → S × List V
  | [] => (s, [])
  | f :: rest =>
    let (t, v) := declare s f
    let (u, vs) := allocate declare t rest
    (u, v :: vs)

def Agree (a b : Layout) : Prop :=
  ∃ x y, compile a = some x ∧ compile b = some y ∧ x = y ∧
    ∀ {S V : Type} (declare : S → Declaration → S × V) (s : S),
      allocate declare s x.functions = allocate declare s y.functions

theorem prove (a b : Layout) (ok : (compile a).isSome = true) (same : compile a = compile b) :
    Agree a b := by
  cases h : compile a with
  | none => rw [h] at ok; contradiction
  | some x =>
    refine ⟨x, x, h, same.symm.trans h, rfl, ?_⟩
    intro S V declare s
    rfl

#print axioms prove
end Parity.PropLinks.Captures
