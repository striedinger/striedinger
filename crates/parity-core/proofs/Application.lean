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

theorem inlineReceiver (base : Step S V V) (get : S → V → Step S V V)
    (args : S → Step S V (List V)) (call : S → V → V → List V → Step S V V) :
    method (temporary base) get args call = method base get args call := by
  rw [eliminate]

def guardStep (test : Step S V Bool) (body : S → Step S V A) (empty : A) :=
  next test fun t b => if b then body t else .done t empty

theorem guardResult (test : Step S V Bool) (body : S → Step S V A) (empty : A) :
    guardStep test body empty =
      (match test with
       | .done s true => body s
       | .done s false => .done s empty
       | .thrown s e => .thrown s e
       | .diverged s => .diverged s) := by
  cases test with
  | done _ b => cases b <;> rfl
  | _ => rfl

theorem skipEffect (test : Step S V Bool) (body : S → Step S V Unit) :
    guardStep test body () =
      next (next test fun t b => .done t (!b)) (fun s skip => if skip then .done s () else body s) := by
  cases test with
  | done _ b => cases b <;> rfl
  | _ => rfl

inductive Phase (V : Type) where
  | input
  | consume (value : V)
  | waitResult (value : V)
  | reject (reason : V)
  | fulfilled
  | failed (reason : V)

inductive Reply (V : Type) where
  | pending
  | normal (value : V)
  | abrupt (reason : V)

def resume (positive hasReject : Bool) (phase : Phase V) (reply : Reply V) : Phase V :=
  match phase with
  | .input =>
    match reply with
    | .pending => .input
    | .normal v => .consume v
    | .abrupt e =>
      bif positive then
        bif hasReject then .reject e else .failed e
      else
        bif !hasReject then .failed e else .reject e
  | .consume v =>
    match reply with
    | .pending => .consume v
    | .normal result => .waitResult result
    | .abrupt e => .failed e
  | .reject _ | .waitResult _ =>
    match reply with
    | .pending => phase
    | .normal _ => .fulfilled
    | .abrupt e => .failed e
  | .failed _ | .fulfilled => phase

def schedule (positive hasReject : Bool) (host : S → Phase V → S × Reply V) :
    Nat → S → Phase V → List (S × Phase V)
  | 0, s, p => [(s,p)]
  | n+1, s, p =>
    let (t, reply) := host s p
    (s,p) :: schedule positive hasReject host n t (resume positive hasReject p reply)

theorem rejectionOrder (h : Bool) (p : Phase V) (r : Reply V) :
    resume true h p r = resume false h p r := by
  cases p <;> cases r <;> cases h <;> rfl

theorem consumerSchedule (hasReject : Bool) (host : S → Phase V → S × Reply V)
    (n : Nat) (s : S) (p : Phase V) :
    schedule true hasReject host n s p = schedule false hasReject host n s p := by
  induction n generalizing s p with
  | zero => rfl
  | succ n ih =>
    let input := host s p
    change (s,p) :: schedule true hasReject host n input.1 (resume true hasReject p input.2) =
      (s,p) :: schedule false hasReject host n input.1 (resume false hasReject p input.2)
    rw [rejectionOrder]
    exact congrArg (List.cons _) (ih _ _)

def history (invoke : Nat → S → Step S V A) (host : S → Nat × S)
    (follow : Step S V A → Option S) : Nat → S → List (Step S V A)
  | 0, _ => []
  | n+1, s =>
    let (i,t) := host s
    let result := invoke i t
    result :: match follow result with
              | none => []
              | some u => history invoke host follow n u

theorem share (localCalls : Nat → S → Step S V A) (shared : S → Step S V A)
    (same : ∀ i t, localCalls i t = shared t)
    (host : S → Nat × S) (follow : Step S V A → Option S) (n : Nat) (s : S) :
    history localCalls host follow n s = history (fun _ => shared) host follow n s := by
  induction n generalizing s with
  | zero => rfl
  | succ n ih =>
    simp only [history, same]
    cases follow (shared (host s).2) with
    | none => rfl
    | some t => exact congrArg (List.cons _) (ih t)

inductive Effect where
  | keep
  | commit
  | unmount

def priorCleanup (dispose : S → V → Step S V Unit) (active : Option V) (s : S) :=
  match active with
  | some v => dispose s v
  | none => .done s ()

def lifecycle (install : S → Step S V (Option V)) (dispose : S → V → Step S V Unit)
    (s : S) (active : Option V) : List Effect → Step S V (Option V)
  | [] => .done s active
  | .keep :: rest => lifecycle install dispose s active rest
  | .commit :: rest =>
    next (priorCleanup dispose active s) fun t _ =>
      next (install t) fun u value => lifecycle install dispose u value rest
  | .unmount :: rest =>
    next (priorCleanup dispose active s) fun t _ => lifecycle install dispose t none rest

theorem sameLifecycle (left right : S → Step S V (Option V))
    (same : ∀ s, left s = right s) (dispose : S → V → Step S V Unit)
    (s : S) (active : Option V) (events : List Effect) :
    lifecycle left dispose s active events = lifecycle right dispose s active events := by
  induction events generalizing s active with
  | nil => rfl
  | cons event rest ih =>
    cases event with
    | keep => exact ih s active
    | unmount =>
      simp only [lifecycle]
      cases priorCleanup dispose active s with
      | done t _ => exact ih t none
      | _ => rfl
    | commit =>
      simp only [lifecycle]
      cases priorCleanup dispose active s with
      | done t _ =>
        change next (left t) (fun u value => lifecycle left dispose u value rest) =
          next (right t) (fun u value => lifecycle right dispose u value rest)
        rw [same t]
        cases right t with
        | done u value => exact ih u value
        | _ => rfl
      | _ => rfl

#print axioms inlineReceiver
#print axioms guardResult
#print axioms skipEffect
#print axioms consumerSchedule
#print axioms share
#print axioms sameLifecycle
inductive Job (S V : Type) where
  | settled (state : S)
  | awaitVoid (state : S)
  | rejected (state : S) (error : V)
  | diverged (state : S)

def settle (suspend : Bool) : Step S V Unit → Job S V
  | .done t _ => if suspend then .awaitVoid t else .settled t
  | .thrown t e => .rejected t e
  | .diverged t => .diverged t

abbrev Action (S V : Type) := S → V → Step S V Unit

def reaction (consumer : Bool) (ok : Action S V) (recover : Option (Action S V))
    (s : S) (input : Except V V) : Job S V :=
  match input with
  | .ok v => settle consumer (ok s v)
  | .error e =>
    match recover with
    | none => .rejected s e
    | some handler => settle false (handler s e)

def discard (between : S → S) (onError : Option (Action S V)) : Job S V → Step S V Unit
  | .settled t | .awaitVoid t => .done t ()
  | .diverged t => .diverged t
  | .rejected t e =>
    match onError with
    | none => .thrown t e
    | some handler => handler (between t) e

theorem discardReactions (left right : Action S V)
    (same : ∀ s v, left s v = right s v) (recover onError : Option (Action S V))
    (between : S → S) (s : S) (input : Except V V) :
    discard between onError (reaction false left recover s input) =
    discard between onError (reaction true right recover s input) := by
  cases input with
  | error => rfl
  | ok v =>
    simp only [reaction, same]
    cases right s v <;> rfl

def activeOnly (current : S → Bool) (effect : Action S V) : Action S V :=
  fun s v => if current s then effect s v else .done s ()

theorem cancelBeforeCatch (current : S → Bool) (stop : S → S)
    (cancelled : ∀ t, current (stop t) = false) (effect : Action S V)
    (t : S) (e : V) (consumer : Bool) :
    discard stop (some (activeOnly current effect)) (settle consumer (.thrown t e)) =
      .done (stop t) () := by
  change (if current (stop t) then effect (stop t) e else Step.done (stop t) ()) = _
  rw [cancelled]
  rfl

#print axioms discardReactions
#print axioms cancelBeforeCatch

def visible : List (Option A) → List A
  | [] => []
  | none :: rest => visible rest
  | some job :: rest => job :: visible rest

theorem visibleAppend (q r : List (Option A)) :
    visible (q ++ r) = visible q ++ visible r := by
  induction q with
  | nil => rfl
  | cons job q ih =>
    cases job with
    | none => exact ih
    | some a => exact congrArg (List.cons a) ih

def pull : List (Option A) → Option (A × List (Option A))
  | [] => none
  | none :: rest => pull rest
  | some job :: rest => some (job, rest)

def dispatch (step : S → A → S × List (Option A)) :
    Nat → S → List (Option A) → List (A × S)
  | 0, _, _ => []
  | n+1, s, q =>
    match pull q with
    | none => []
    | some (job, rest) =>
      let (t, more) := step s job
      (job,t) :: dispatch step n t (rest ++ more)

theorem pullVisible (q : List (Option A)) :
    visible q = match pull q with
                | none => []
                | some (job,rest) => job :: visible rest := by
  induction q with
  | nil => rfl
  | cons job q ih =>
    cases job with
    | none => exact ih
    | some _ => rfl

theorem fifoReactions (left right : S → A → S × List (Option A))
    (effects : ∀ s j, (left s j).1 = (right s j).1)
    (enqueued : ∀ s j, visible (left s j).2 = visible (right s j).2)
    (n : Nat) (s : S) (q r : List (Option A)) (paired : visible q = visible r) :
    dispatch left n s q = dispatch right n s r := by
  induction n generalizing s q r with
  | zero => rfl
  | succ n ih =>
    rw [pullVisible q, pullVisible r] at paired
    cases hq : pull q with
    | none =>
      cases hr : pull r with
      | some b =>
        obtain ⟨_,_⟩ := b
        rw [hq, hr] at paired
        cases paired
      | none =>
        rw [dispatch, dispatch, hq, hr]
    | some a =>
      obtain ⟨j, qs⟩ := a
      cases hr : pull r with
      | none =>
        rw [hq, hr] at paired
        cases paired
      | some b =>
        obtain ⟨k, rs⟩ := b
        rw [hq, hr] at paired
        obtain ⟨rfl, tails⟩ := List.cons.inj paired
        rw [dispatch, dispatch, hq, hr]
        change (j,(left s j).1) :: dispatch left n (left s j).1 (qs ++ (left s j).2) = (j,(right s j).1) :: dispatch right n (right s j).1 (rs ++ (right s j).2)
        rw [effects]
        apply congrArg (List.cons _)
        apply ih
        rw [visibleAppend, visibleAppend, tails, enqueued]

#print axioms fifoReactions

def finish (fallback : A) (r : Step S V (Option A)) : Step S V A :=
  next r fun s x => .done s (x.getD fallback)

def returning (r : Step S V A) : Step S V (Option A) :=
  next r fun s x => .done s (some x)

def handled (r : Step S V A) (recover : S → V → Step S V A) : Step S V A :=
  match r with
  | .thrown s e => recover s e
  | .done s x => .done s x
  | .diverged s => .diverged s

theorem tryResult (k : A) (body : Step S V (Option A)) (recover : S → V → Step S V A) :
    finish k (handled body (fun s e => returning (recover s e))) =
    handled (finish k body) recover := by
  cases body with
  | thrown s e =>
    change finish k (returning (recover s e)) = recover s e
    cases recover s e <;> rfl
  | _ => rfl

#print axioms tryResult

theorem catchResult (k : A) (body : Step S V A) (recover : S → V → Step S V (Option A)) :
    finish k (handled (returning body) recover) =
    handled body (fun s e => finish k (recover s e)) := by
  cases body <;> rfl

#print axioms catchResult

end Parity.Application
