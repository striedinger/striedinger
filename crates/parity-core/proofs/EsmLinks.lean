namespace Parity.EsmLinks

abbrev Name := Nat
abbrev Binding := Option Name × Name
abbrev Link := Name × Binding
abbrev Export := Name × Name × Name

structure Plan where
  requests : List Name
  imports : List Link
  indirect : List Export

def has (x : Name) : List Name → Bool
  | [] => false
  | y :: ys => x == y || has x ys

def request (xs : List Name) (x : Name) : List Name :=
  if has x xs then xs else xs ++ [x]

def bind (p : Plan) (x : Name) (items : List Binding) : Plan :=
  { p with requests := request p.requests x,
           imports := p.imports ++ items.map (fun i => (x, i)) }

def forward (p : Plan) (x imported exported : Name) : Plan :=
  { p with requests := request p.requests x,
           indirect := p.indirect ++ [(x, imported, exported)] }

def expose (p : Plan) (localName exported : Name) : Option Plan := do
  let (x, imported, _) ← p.imports.find? (fun i => i.2.2 == localName)
  let source ← imported
  return { p with indirect := p.indirect ++ [(x, source, exported)] }

theorem selfEq (x : Nat) : Nat.beq x x = true := by
  induction x with
  | zero => rfl
  | succ _ ih => exact ih

theorem last (xs : List Name) (x : Name) : has x (xs ++ [x]) = true := by
  induction xs with
  | nil =>
    change (Nat.beq x x || false) = true
    rw [selfEq]
    rfl
  | cons y ys ih =>
    change (x == y || has x (ys ++ [x])) = true
    rw [ih]
    cases x == y <;> rfl

theorem duplicate (xs : List Name) (x : Name) :
    request (request xs x) x = request xs x := by
  have h : has x (request xs x) = true := by
    unfold request
    split
    · assumption
    · exact last xs x
  exact ite_eq_left h

theorem distribute {A B : Type} (f : A → B) (xs ys : List A) :
    (xs ++ ys).map f = xs.map f ++ ys.map f := by
  induction xs with
  | nil => rfl
  | cons x _ ih => exact congrArg (List.cons (f x)) ih

theorem assoc {A : Type} (xs ys zs : List A) :
    (xs ++ ys) ++ zs = xs ++ (ys ++ zs) := by
  induction xs with
  | nil => rfl
  | cons x _ ih => exact congrArg (List.cons x) ih

theorem split (p : Plan) (x : Name) (a b : List Binding) :
    bind p x (a ++ b) = bind (bind p x a) x b := by
  unfold bind
  dsimp
  rw [duplicate, distribute, assoc]

theorem reexport (p : Plan) (x imported localName exported : Name)
    (found : p.imports.find? (fun i => i.2.2 == localName) = some (x, some imported, localName))
    (requested : has x p.requests = true) :
    expose p localName exported = some (forward p x imported exported) := by
  unfold expose forward request
  rw [found, ite_eq_left requested]
  rfl

variable {State Error : Type}
abbrev Action (A : Type) (S E : Type) := A → S → Except E S

def perform {A : Type} (step : Action A State Error) :
    List A → Except Error State → Except Error State
  | [], result => result
  | _ :: _, .error e => .error e
  | item :: rest, .ok s => perform step rest (step item s)

theorem append {A : Type} (step : Action A State Error) (a b : List A) (s : Except Error State) :
    perform step (a ++ b) s = perform step b (perform step a s) := by
  induction a generalizing s with
  | nil => rfl
  | cons item rest ih =>
    cases s with
    | ok state => exact ih (step item state)
    | error e => cases b <;> rfl

theorem sameLink (resolve : Action Export State Error) (create : Action Link State Error)
    (load : List Name → Except Error State) (left right : Plan)
    (requests : left.requests = right.requests)
    (imports : left.imports = right.imports)
    (indirect : left.indirect = right.indirect)
    (suffixExports : List Export) (suffixImports : List Link)
    (suffixRequests : List Name) :
    let start := fun (p : Plan) =>
      perform resolve (p.indirect ++ suffixExports) (load (suffixRequests.foldl request p.requests))
    perform create (left.imports ++ suffixImports) (start left) =
      perform create suffixImports (perform create right.imports
        (perform resolve suffixExports (perform resolve right.indirect
          (load (suffixRequests.foldl request right.requests))))) := by
  dsimp only
  rw [requests, imports, indirect, append, append resolve]

end Parity.EsmLinks

#print axioms Parity.EsmLinks.split
#print axioms Parity.EsmLinks.reexport
#print axioms Parity.EsmLinks.sameLink
