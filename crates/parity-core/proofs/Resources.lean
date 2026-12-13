namespace Parity.Resources

inductive Traversal where
  | none | all | first | twice

structure Model where
  setup : Bool
  cleanup : Bool
  branchOn : Bool
  ticketEqual : Option Bool
  releaseOnLeave : Bool
  releaseOnReject : Bool
  traversal : Traversal

inductive Event where
  | leave
  | settle (slot : Nat) (grant latest : Bool)

open Event

abbrev Schedule := List Event
abbrev Trace := List (Nat × Nat × Nat)

def schedules : List Schedule :=
  [false, true].flatMap fun a =>
    let one := settle 0 a true
    [[leave, one], [one, leave]] ++
    [false, true].flatMap fun b =>
      let x := settle 0 a false
      let y := settle 1 b true
      [[leave,x,y], [x,leave,y], [x,y,leave],
       [leave,y,x], [y,leave,x], [y,x,leave]]

def tracks : Traversal → List Nat
  | .none => []
  | .all => [0,1]
  | .first => [0]
  | .twice => [0,0,1,1]

def stop (m : Model) (step : Nat) : Option Nat → Trace
  | none => []
  | some slot => (tracks m.traversal).map fun t => (step,slot,t)

def execute (m : Model) : Nat → Bool → Option Nat → Schedule → Trace
  | _, _, _, [] => []
  | n, _, held, leave :: rest =>
      (if m.releaseOnLeave then stop m n held else []) ++ execute m (n+1) m.cleanup none rest
  | n, flag, held, settle slot grant latest :: rest =>
      if grant then
        if (flag == m.branchOn) || (m.ticketEqual == some latest) then
          stop m n (some slot) ++ execute m (n+1) flag held rest
        else execute m (n+1) flag (some slot) rest
      else if m.releaseOnReject then
        stop m n held ++ execute m (n+1) flag none rest
      else execute m (n+1) flag held rest

def run (m : Model) := execute m 0 m.setup none

def once (log : Trace) (id track : Nat) : Bool :=
  (log.filter fun item => item.2 == (id,track)).length == 1

def complete (m : Model) : Bool :=
  schedules.all fun s =>
    let log := run m s
    s.all fun e => match e with
      | settle id grant _ => if grant then once log id 0 && once log id 1 else true
      | leave => true

private theorem agree (f g : Schedule → Trace) (inputs : List Schedule)
    (h : inputs.map f = inputs.map g) (s : Schedule) (mem : s ∈ inputs) : f s = g s := by
  induction inputs with
  | nil => cases mem
  | cons x xs ih =>
    change f x :: xs.map f = g x :: xs.map g at h
    have eq := List.cons.inj h
    cases mem with
    | head => exact eq.1
    | tail _ rest => exact ih eq.2 rest

theorem traces (a b : Model) (h : schedules.map (run a) = schedules.map (run b))
    (s : Schedule) (mem : s ∈ schedules) : run a s = run b s :=
  agree _ _ schedules h s mem

#print axioms traces
end Parity.Resources
