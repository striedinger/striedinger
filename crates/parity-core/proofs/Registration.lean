namespace Parity.Registration
open Callback

structure Site where
  fragments : List String
  success : Tail
  failure : Tail
  discarded : Bool

inductive Event (V : Type) where
  | fulfilled (value : V)
  | rejected (reason : V)
  | external (event : V)

inductive Job (V : Type) where
  | run (event : Event V)
  | resume

inductive Effect (V S T : Type) where
  | done (state : S) (trace : T)
  | threw (reason : V) (state : S) (trace : T)
  | diverged (trace : T)

variable {V S T : Type}

def body : Effect V S T → Body V S T
  | .done s t => .normal s t
  | .threw x s t => .thrown x s t
  | .diverged t => .diverges t

def tail (site : Site) : Event V → Tail
  | .fulfilled _ => site.success
  | .rejected _ => site.failure
  | .external _ => .fallthrough

def visible : List (Job V) → List (Event V)
  | [] => []
  | .resume :: jobs => visible jobs
  | .run e :: jobs => e :: visible jobs

def next (wrapper : Bool) (event : Event V) (result : Observation V S T)
    (jobs : List (Job V)) :=
  match wrapper with
  | false => jobs
  | true =>
    match event with
    | .rejected _ | .external _ => jobs
    | .fulfilled _ =>
      match result with
      | .result .. => jobs ++ [Job.resume]
      | .exception .. | .diverges _ => jobs

theorem hidden (jobs : List (Job V)) :
    visible (jobs ++ [Job.resume]) = visible jobs := by
  induction jobs with
  | nil => rfl
  | cons j js ih =>
    cases j with
    | resume => exact ih
    | run e => exact congrArg (List.cons e) ih

theorem silentStep (e : Event V) (result : Observation V S T) (jobs : List (Job V)) :
    visible (next true e result jobs) = visible jobs := by
  cases e <;> cases result <;> first | rfl | exact hidden jobs

abbrev Behavior (V S T : Type) :=
  List String → Event V → S → Effect V S T × List (Job V)

def execute (site : Site) (wrapper : Bool) (undef : V) (act : Behavior V S T) :
    Nat → S → List (Event V) → List (Event V × Observation V S T)
  | 0, _, _ => []
  | _ + 1, _, [] => []
  | fuel + 1, state, e :: rest =>
    let (eff, spawned) := act site.fragments e state
    let output := finish undef (appendTail undef (tail site e) (body eff))
    let queue := rest ++ visible (next wrapper e output spawned)
    (e, output) :: match output with
      | .diverges _ => []
      | .exception _ s _ | .result _ s _ => execute site wrapper undef act fuel s queue

def Agreement (a b : Site) : Prop :=
  (a.discarded && b.discarded) = true ∧ ∀ {X Y Z : Type} (undef : X) (act : Behavior X Y Z) (fuel : Nat)
    (state : Y) (scheduled : List (Event X)),
    execute a false undef act fuel state scheduled =
    execute b true undef act fuel state scheduled

theorem verify (a b : Site) (fragments : a.fragments = b.fragments)
    (unused : (a.discarded && b.discarded) = true) : Agreement a b := by
  refine ⟨unused, ?_⟩
  intro X Y Z undef act fuel
  induction fuel with
  | zero => intros; rfl
  | succ fuel ih =>
    intro s events
    cases events with
    | nil => rfl
    | cons e es =>
      rw [execute, execute, fragments]
      dsimp only
      rw [sameCompletion undef (tail a e) (tail b e), silentStep]
      cases finish undef (appendTail undef (tail b e) (body (act b.fragments e s).1)) with
      | diverges => rfl
      | exception | result => exact congrArg (List.cons _) (ih _ _)

#print axioms verify
end Parity.Registration
