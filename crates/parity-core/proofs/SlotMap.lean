namespace Parity.PropLinks
open DataProps

abbrev Slots := List (Nat × Nat)

def independent : Slots → Bool
  | [] => true
  | (a,b) :: rest =>
    rest.all (fun p => p.1 != a && p.2 != b) && independent rest

def original (slots : Slots) (k : Nat) : Nat :=
  match slots.find? (fun p => p.2 == k) with
  | some p => p.1
  | none => k

mutual
  def renameExpr (f : Nat → Nat) : Expr → Expr
    | .read i => .read (f i)
    | .literal t => .literal t
    | .get e k => .get (renameExpr f e) k
    | .optionalGet e k => .optionalGet (renameExpr f e) k
    | .binary op l r => .binary op (renameExpr f l) (renameExpr f r)
    | .segment t => .segment t
    | .interpolate l r tok => .interpolate (renameExpr f l) (renameExpr f r) tok
    | .method e k xs => .method (renameExpr f e) k (renameValues f xs)
    | .applyValue e xs => .applyValue (renameExpr f e) (renameValues f xs)
    | .globalMath => .globalMath
    | .globalBoolean => .globalBoolean
    | .allocation info slots => .allocation info (slots.map f)
    | .negate e => .negate (renameExpr f e)
    | .choose c a b => .choose (renameExpr f c) (renameExpr f a) (renameExpr f b)
    | .object obj => .object (renameConfig f obj)
    | .globalUndefined => .globalUndefined
    | .logical op l r => .logical op (renameExpr f l) (renameExpr f r)
    | .array xs => .array (renameValues f xs)
    | .closure info slots body => .closure info (slots.map f) body
    | .call i name xs => .call (f i) name (renameValues f xs)

  def renameValues (f : Nat → Nat) : Values → Values
    | .nil => .nil
    | .cons e t => .cons (renameExpr f e) (renameValues f t)

  def renameConfig (f : Nat → Nat) : Config → Config
    | .empty => .empty
    | .put k v t => .put k (renameExpr f v) (renameConfig f t)
    | .branch c a b t =>
      .branch (renameExpr f c) (renameConfig f a) (renameConfig f b) (renameConfig f t)
end

mutual
  def reads : Expr → List Nat
    | .read i => [i]
    | .literal _ => []
    | .get e _ | .optionalGet e _ | .negate e => reads e
    | .segment _ | .globalMath | .globalBoolean => []
    | .binary _ l r | .interpolate l r _ => reads l ++ reads r
    | .method e _ xs | .applyValue e xs => reads e ++ valueReads xs
    | .allocation _ slots => slots
    | .choose c a b => reads c ++ reads a ++ reads b
    | .object obj => configReads obj
    | .globalUndefined => []
    | .logical _ l r => reads l ++ reads r
    | .array xs => valueReads xs
    | .closure _ slots _ => slots
    | .call i _ xs => i :: valueReads xs

  def valueReads : Values → List Nat
    | .nil => []
    | .cons e t => reads e ++ valueReads t

  def configReads : Config → List Nat
    | .empty => []
    | .put _ v t => reads v ++ configReads t
    | .branch c a b t => reads c ++ configReads a ++ configReads b ++ configReads t
end

def callbackLayout (arity : Nat) (slots : List Nat) (body : Expr) : Bool :=
  let used := reads body
  independent (slots.zip slots) &&
    used.all (fun i => decide (i < arity + slots.length)) &&
    (List.range slots.length).all (fun i => used.contains (arity + i))

def checkedClosure (info : Template) (slots : List Nat) (body : Expr)
    (_ : callbackLayout info.arity slots body = true) : Expr :=
  .closure info slots body

def covers (slots : Slots) (a b : Config) : Bool :=
  let xs := configReads a
  let ys := configReads b
  independent slots && xs.all (slots.map Prod.fst).contains &&
    ys.all (slots.map Prod.snd).contains && slots.all (fun p => xs.contains p.1 && ys.contains p.2)

variable {S V A B : Type}

def remap (m : Machine S V) (f : Nat → Nat) : Machine S V :=
  { m with read := fun s i => m.read s (f i) }

theorem captureRename (m : Machine S V) (f : Nat → Nat) (slots : List Nat) :
    capture m (slots.map f) = capture (remap m f) slots := by
  induction slots with
  | nil => rfl
  | cons i rest ih => exact congrArg (List.cons (fun s => m.read s (f i))) ih

theorem closeRename (m : Machine S V) (f : Nat → Nat) (info : Template)
    (slots : List Nat) (body : Expr) :
    close m info (slots.map f) body = close (remap m f) info slots body := by
  unfold close
  rw [captureRename]

theorem invokeRename (m : Machine S V) (f : Nat → Nat) (info : Template)
    (slots : List Nat) (body : Expr) (s : S) (args : List V) :
    invokeClosure m (close m info (slots.map f) body) s args =
    invokeClosure (remap m f) (close (remap m f) info slots body) s args := by
  rw [closeRename]
  rfl

#print axioms invokeRename

theorem nextSame {a b : Step S V A} {l r : S → A → Step S V B}
    (h : a = b) (k : ∀ t v, l t v = r t v) : next a l = next b r := by
  cases h
  cases a with
  | mk t result =>
    cases result with
    | error => rfl
    | ok v => exact k t v

mutual
  theorem evalRename (m : Machine S V) (f : Nat → Nat) (s : S) (e : Expr) :
      eval m s (renameExpr f e) = eval (remap m f) s e := by
    cases e with
    | read | literal | globalUndefined | globalMath | globalBoolean | segment => rfl
    | allocation info slots =>
      rw [renameExpr, eval, eval, captureRename]
      rfl
    | binary op l r =>
      rw [renameExpr, eval, eval]
      refine nextSame (evalRename m f s l) ?_
      intro t a
      refine nextSame (evalRename m f t r) ?_
      intro u b
      cases op <;> rfl
    | interpolate l r tok =>
      rw [renameExpr, eval, eval]
      exact nextSame (evalRename m f s l) (fun t _ =>
        nextSame (evalRename m f t r) (fun _ _ => rfl))
    | method e k xs =>
      rw [renameExpr, eval, eval]
      refine nextSame (evalRename m f s e) ?_
      intro t obj
      exact nextSame rfl (fun u _ => nextSame (valuesRename m f u xs) (fun _ _ => rfl))
    | applyValue e xs =>
      rw [renameExpr, eval, eval]
      exact nextSame (evalRename m f s e) (fun t _ =>
        nextSame (valuesRename m f t xs) (fun _ _ => rfl))
    | get e k | negate e | optionalGet e k =>
      rw [renameExpr, eval, eval]
      exact nextSame (evalRename m f s e) (fun _ _ => rfl)
    | object obj =>
      rw [renameExpr, eval, eval]
      exact nextSame (buildRename m f s obj) (fun _ _ => rfl)
    | choose c a b =>
      rw [renameExpr, eval, eval]
      refine nextSame (evalRename m f s c) ?_
      intro t v
      change _ = (if m.truth v then _ else _)
      cases m.truth v
      · exact evalRename m f t b
      · exact evalRename m f t a
    | logical op l r =>
      rw [renameExpr, eval, eval]
      refine nextSame (evalRename m f s l) ?_
      intro t v
      have same : takeRight (remap m f) v op = takeRight m v op := by cases op <;> rfl
      rw [same]
      cases takeRight m v op
      · rfl
      · exact evalRename m f t r
    | array xs =>
      rw [renameExpr, eval, eval]
      exact nextSame (valuesRename m f s xs) (fun _ _ => rfl)
    | closure info slots body =>
      rw [renameExpr, eval, eval, closeRename]
      rfl
    | call i name xs =>
      rw [renameExpr, eval, eval]
      exact nextSame rfl (fun t _ => nextSame (valuesRename m f t xs) (fun _ _ => rfl))
  termination_by structural e

  theorem valuesRename (m : Machine S V) (f : Nat → Nat) (s : S) (xs : Values) :
      evalValues m s (renameValues f xs) = evalValues (remap m f) s xs := by
    cases xs with
    | nil => rfl
    | cons e t =>
      rw [renameValues, evalValues, evalValues]
      exact nextSame (evalRename m f s e) (fun u _ =>
        nextSame (valuesRename m f u t) (fun _ _ => rfl))
  termination_by structural xs

  theorem buildRename (m : Machine S V) (f : Nat → Nat) (s : S) (c : Config) :
      build m s (renameConfig f c) = build (remap m f) s c := by
    cases c with
    | empty => rfl
    | put k v t =>
      rw [renameConfig, build, build]
      exact nextSame (evalRename m f s v) (fun u _ =>
        nextSame (buildRename m f u t) (fun _ _ => rfl))
    | branch cond yes no tail =>
      rw [renameConfig, build, build]
      refine nextSame (evalRename m f s cond) ?_
      intro t v
      refine nextSame ?_ (fun u _ => nextSame (buildRename m f u tail) (fun _ _ => rfl))
      change _ = (if m.truth v then _ else _)
      cases m.truth v
      · exact buildRename m f t no
      · exact buildRename m f t yes
  termination_by structural c
end

def MappedAgree (slots : Slots) (a b : Config) (fields : List Key) (collect : Bool) : Prop :=
  covers slots a b = true ∧
  ∀ {S V R : Type} (m : Machine S V) (s : S) (lookup : V → Option V)
    (inherited fallback : Key → Option V) (body : S → List (Option V) → Option (Entries V) → R),
    let bs := pattern fields fallback
    let right := remap m (original slots)
    checked valid (build m s a) ∧ build m s a = build right s b ∧
    invoke true lookup inherited bs collect body (build m s a) =
      invoke false lookup inherited bs collect body (build right s b)

theorem mapped (slots : Slots) (a b : Config) (fields : List Key) (collect : Bool)
    (unique : covers slots a b = true)
    (same : a = renameConfig (original slots) b) (ok : allKeys a valid = true) :
    MappedAgree slots a b fields collect := by
  refine ⟨unique, ?_⟩
  intro S V R m s lookup inherited fallback body
  dsimp only
  rw [← buildRename, ← same]
  exact arguments a a fields collect rfl ok m s lookup inherited fallback body

#print axioms mapped
end Parity.PropLinks
