namespace Parity.PropLinks.Flow
open DataProps

structure Plan where
  parameters : List Init.Pattern
  locals : List Nat
  imports : List (Nat × Init.ImportRef)
  path : List Action
  config : Config

inductive Code where
  | finish (config : Config)
  | test (role : Role) (value : Expr) (rest : Code)
  | hoist (info : Declaration) (rest : Code)
  | iterate (pattern : List (Option Unit)) (value : Expr) (rest : Code)
  | bind (value : Expr) (rest : Code)
  | callImport (index : Nat) (rest : Code)

structure Program where
  parameters : List Init.Pattern
  imports : List Init.ImportRef
  code : Code

def argumentsAt (i : Nat) : List Init.Pattern → Init.Steps
  | [] => []
  | p :: ps => (.argument i, p) :: argumentsAt (i+1) ps

def bindings : List Action → List Nat
  | [] => []
  | a :: rest =>
    match a.op with
    | .storeSlot i _ | .hoist i _ | .call0 i _ => i :: bindings rest
    | .iterate pattern _ => pattern.filterMap id ++ bindings rest
    | .fragment | .evaluate _ => bindings rest

def lower (imports : List Nat) (config : Config) (locals : List Nat) :
    List Action → Option Code
  | [] =>
    let slots := locals ++ imports
    if (configReads config).all slots.contains && allKeys config valid
    then some (.finish (renameConfig (Init.locate slots) config)) else none
  | a :: tail =>
    let slots := locals ++ imports
    match a.op with
    | .evaluate e =>
      if (reads e).all slots.contains then
        (lower imports config locals tail).map (.test a.role (renameExpr (Init.locate slots) e))
      else none
    | .storeSlot i e =>
      if !slots.contains i && (reads e).all slots.contains then
        (lower imports config (locals ++ [i]) tail).map (.bind (renameExpr (Init.locate slots) e))
      else none
    | .hoist i info =>
      if slots.contains i then none else
        (Captures.relocate (locals ++ (i :: bindings tail)) info).bind fun closure =>
          (lower imports config (locals ++ [i]) tail).map (.hoist closure)
    | .iterate pattern e =>
      let added := pattern.filterMap id
      let all := slots ++ added
      if independent (all.zip all) && (reads e).all slots.contains then
        let mask := pattern.map fun opt => opt.map fun _ => ()
        (lower imports config (locals ++ added) tail).map
          (.iterate mask (renameExpr (Init.locate slots) e))
      else none
    | .call0 i callee =>
      if !slots.contains i && imports.contains callee then
        (lower imports config (locals ++ [i]) tail).map (.callImport (Init.locate slots callee))
      else none
    | .fragment => none

def compile (p : Plan) : Option Program :=
  let imports := p.imports.map Prod.fst
  let slots := p.locals ++ imports
  if p.locals.length == Init.size (argumentsAt 0 p.parameters) && independent (slots.zip slots)
  then (lower imports p.config p.locals p.path).map
    (fun code => ⟨p.parameters, p.imports.map Prod.snd, code⟩)
  else none

variable {S V R : Type}

def execute (m : Machine S V) (io : Init.Inputs S V) (effects : Effects S V)
    (imports : List Init.ImportRef)
    (vs : List V) (s : S) : Code → Step S V (Option (Entries V))
  | .finish c =>
    next (build (Init.environment m io imports vs) s c) fun t fields => (t, .ok (some fields))
  | .test role e rest =>
    next (eval (Init.environment m io imports vs) s e) fun t v =>
      if continues m role v then execute m io effects imports vs t rest else (t, .ok none)
  | .hoist info rest =>
    let (t, v) := effects.declare s info
    execute m io effects imports (vs ++ [v]) t rest
  | .iterate pattern e rest =>
    next (eval (Init.environment m io imports vs) s e) fun t v =>
      next (effects.iterator.bindPattern m (fun u _ _ => u) t v pattern) fun u values =>
        execute m io effects imports (vs ++ values) u rest
  | .callImport index rest =>
    next ((Init.environment m io imports vs).read s index) fun t callee =>
      next (effects.call0 t callee) fun u v =>
        execute m io effects imports (vs ++ [v]) u rest
  | .bind e rest =>
    next (eval (Init.environment m io imports vs) s e) fun t v =>
      execute m io effects imports (vs ++ [v]) t rest

def run (m : Machine S V) (io : Init.Inputs S V) (effects : Effects S V)
    (args : List V) (s : S) (p : Program) : Step S V (Option (Entries V)) :=
  next (Init.prepare m io effects args s (argumentsAt 0 p.parameters)) fun t vs =>
    execute m io effects p.imports vs t p.code

def finish (writable : Bool) (lookup : V → Option V) (inherited : Key → Option V)
    (bs : List (Binding Key V)) (collect : Bool)
    (body : S → List (Option V) → Option (Entries V) → R)
    (out : Step S V (Option (Entries V))) : Step S V (Option R) :=
  next out fun t result =>
    match result with
    | none => (t, .ok none)
    | some entries =>
      let props : Props Key V := ⟨fun k => property lookup inherited k entries, entries⟩
      (t, .ok (some (observe writable props bs collect (body t))))

def Agree (a b : Plan) (fields : List Key) (collect : Bool) : Prop :=
  ∃ x y, compile a = some x ∧ compile b = some y ∧
    ∀ {S V R : Type} (m : Machine S V) (io : Init.Inputs S V) (effects : Effects S V)
      (args : List V) (s : S) (lookup : V → Option V) (inherited fallback : Key → Option V)
      (body : S → List (Option V) → Option (Entries V) → R),
      let p := run m io effects args s x
      let q := run m io effects args s y
      let bs := pattern fields fallback
      p = q ∧ finish true lookup inherited bs collect body p =
        finish false lookup inherited bs collect body q

theorem prove (a b : Plan) (fields : List Key) (collect : Bool)
    (ok : (compile a).isSome = true) (same : compile a = compile b) :
    Agree a b fields collect := by
  cases h : compile a with
  | none => rw [h] at ok; contradiction
  | some x =>
    refine ⟨x, x, h, same.symm.trans h, ?_⟩
    intro S V R m io effects args s lookup inherited fallback body
    refine ⟨rfl, ?_⟩
    cases run m io effects args s x with
    | mk t result =>
      cases result with
      | error => rfl
      | ok opt =>
        cases opt with
        | none => rfl
        | some entries =>
          unfold finish next
          dsimp only
          rw [relocation]

#print axioms prove
end Parity.PropLinks.Flow
