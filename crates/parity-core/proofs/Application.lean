namespace Parity.Application

inductive Step (S V A : Type) where
  | done (s : S) (value : A)
  | thrown (s : S) (error : V)
  | diverged (s : S)

variable {S V A B R : Type}

def next (r : Step S V A) (k : S → A → Step S V B) : Step S V B :=
  match r with
  | .done s v => k s v
  | .thrown s e => .thrown s e
  | .diverged s => .diverged s

structure Ops (S V : Type) where
  requireObject : S → V → Step S V Unit
  lookup : S → V → Nat → Step S V (Option V)
  copyRest : S → V → List Nat → Step S V V

abbrev Field (V : Type) := Nat × Option V
abbrev Cells (V : Type) := List (Bool × Option V)

def bindFields (ops : Ops S V) (obj : V) (writable : Bool) (s : S) :
    List (Field V) → Step S V (Cells V)
  | [] => .done s []
  | (key, fallback) :: rest =>
    next (ops.lookup s obj key) fun t found =>
      next (bindFields ops obj writable t rest) fun u cells =>
        .done u ((writable, found.orElse (fun _ => fallback)) :: cells)

def expose (r : Step S V (Cells V)) : Step S V (List (Option V)) :=
  next r fun s cells => .done s (cells.map Prod.snd)

def prepend (value : Option V) (r : Step S V (List (Option V))) :=
  next r fun t vs => .done t (value :: vs)

theorem push (r : Step S V (Cells V)) (w : Bool) (value : Option V) :
    expose (next r fun u cells => .done u ((w, value) :: cells)) =
      prepend value (expose r) := by
  cases r <;> rfl

theorem reads (ops : Ops S V) (obj : V) (s : S) (fields : List (Field V)) :
    expose (bindFields ops obj true s fields) = expose (bindFields ops obj false s fields) := by
  induction fields generalizing s with
  | nil => rfl
  | cons field rest ih =>
    obtain ⟨key, fallback⟩ := field
    unfold bindFields
    cases ops.lookup s obj key with
    | thrown | diverged => rfl
    | done t found =>
      let v := found.orElse (fun _ => fallback)
      exact (push (bindFields ops obj true t rest) true v).trans
        ((congrArg (prepend v) (ih t)).trans
          (push (bindFields ops obj false t rest) false v).symm)

def invoke (ops : Ops S V) (obj : V) (s : S) (writable : Bool)
    (fields : List (Field V)) (collect : Bool)
    (body : S → List (Option V) → Option V → Step S V R) : Step S V R :=
  next (ops.requireObject s obj) fun t _ =>
    next (expose (bindFields ops obj writable t fields)) fun u values =>
      if collect then
        next (ops.copyRest u obj (fields.map Prod.fst)) fun v copied =>
          body v values (some copied)
      else body u values none

theorem relocate (ops : Ops S V) (obj : V) (s : S)
    (fields : List (Field V)) (collect : Bool)
    (body : S → List (Option V) → Option V → Step S V R) :
    invoke ops obj s true fields collect body = invoke ops obj s false fields collect body := by
  unfold invoke
  cases ops.requireObject s obj with
  | thrown | diverged => rfl
  | done t _ =>
    dsimp only [next]
    rw [reads]

def temporary (r : Step S V A) : Step S V A :=
  next r fun t value => .done t value

theorem eliminate (r : Step S V A) : temporary r = r := by
  cases r <;> rfl

def method (base : Step S V V) (get : S → V → Step S V V)
    (args : S → Step S V (List V)) (call : S → V → V → List V → Step S V V) :=
  next base fun t receiver =>
    next (get t receiver) fun u fn =>
      next (args u) fun v values => call v receiver fn values

theorem awaitMethod (base : Step S V V) (get : S → V → Step S V V)
    (args : S → Step S V (List V)) (call : S → V → V → List V → Step S V V)
    (suspend : S → V → Step S V V) :
    temporary (next (method base get args call) suspend) =
      next (method base get args call) suspend := eliminate _

theorem select (test : Step S V Bool) (yes no : S → Step S V A) :
    (next test fun s cond => if cond then yes s else no s) =
    (match test with
     | .done t true => yes t
     | .done t false => no t
     | .thrown t e => .thrown t e
     | .diverged t => .diverged t) := by
  cases test with
  | done _ cond => cases cond <;> rfl
  | _ => rfl

def run (s : S) : List (S → Step S V Unit) → Step S V Unit
  | [] => .done s ()
  | action :: rest => next (action s) fun t _ => run t rest

theorem insertInert (s : S) (prior suffix : List (S → Step S V Unit)) :
    run s (prior ++ suffix) = run s (prior ++ ((fun t => .done t ()) :: suffix)) := by
  induction prior generalizing s with
  | nil => rfl
  | cons op rest ih =>
    simp only [List.cons_append, run]
    cases op s with
    | done t _ => exact ih t
    | _ => rfl

#print axioms relocate
#print axioms eliminate
#print axioms awaitMethod
#print axioms select
#print axioms insertInert
end Parity.Application
