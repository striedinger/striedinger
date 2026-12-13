namespace Parity.Panels
open Parity.Choices

def project (c : Control) (guard : Nat) (h : Handler) : Model :=
  ⟨c.initial == guard, c.labels.map (fun x => x == guard), c.notifyOther && !c.useCurrent, h⟩

private def row (switches hit : Bool) : Row :=
  if switches then (hit,hit) else (false,true)

private theorem lookup (s g : Nat) (switches : Bool) (xs : List Nat) (i : Nat) :
    step ((xs.map (fun x => x == g)).map (row switches)) (s == g) i =
    ((if switches then label s xs i else s) == g) := by
  induction xs generalizing i with
  | nil => cases switches <;> rfl
  | cons x xs ih =>
    cases i with
    | zero =>
      change step (row switches (x == g) :: _) (s == g) 0 = ((if switches then x else s) == g)
      cases switches <;> cases test : (s == g) <;> first | rfl | exact test.symm
    | succ n => exact ih n

private theorem natEq (x y : Nat) (ok : (x == y) = true) : x = y := by
  induction x generalizing y with
  | zero => cases y with
    | zero => rfl
    | succ y => contradiction
  | succ x ih => cases y with
    | zero => contradiction
    | succ y => exact congrArg Nat.succ (ih y ok)

private theorem value (s v : Nat) (same other current : Bool) :
    (if other && !current then v else s) =
    (if (if v == s then same else other) then some (if current then s else v) else none).getD s := by
  cases test : (v == s) with
  | false => cases other <;> cases current <;> rfl
  | true =>
    have eq : v = s := natEq v s test
    subst v
    cases same <;> cases other <;> cases current <;> rfl

def visible (c : Control) (g : Nat) : Nat → List Nat → List Bool
  | s, [] => [s == g]
  | s, i :: rest => (s == g) :: visible c g (advance c s i) rest

theorem projection (c : Control) (g : Nat) (h : Handler) (events : List Nat) (equal : Bool) :
    (observe (compile (project c g h)) events equal).1 = visible c g c.initial events := by
  have history : ∀ s, walk (compile (project c g h)).2.1 (s == g) events =
      visible c g s events := by
    induction events with
    | nil => intro s; rfl
    | cons i rest ih =>
      intro s
      have eq : step (compile (project c g h)).2.1 (s == g) i =
          (advance c s i == g) :=
        (lookup s g (c.notifyOther && !c.useCurrent) c.labels i).trans
          (congrArg (fun v => v == g) (value s (label s c.labels i) c.notifyEq c.notifyOther c.useCurrent))
      change (s == g) :: walk _ (step _ _ i) rest = (s == g) :: visible _ _ (advance c s i) rest
      rw [eq]
      exact congrArg (List.cons (s == g)) (ih _)
  exact history c.initial

def result (c : Control) (guard : Nat) (m : Model) (events : List Nat) (equal : Bool) :
    List Bool × Option Bool :=
  (visible c guard c.initial events, (observe (compile m) events equal).2)

theorem checked (c d : Control) (g f : Nat) (a b : Model)
    (left : project c g a.handler = a) (right : project d f b.handler = b)
    (tables : compile a = compile b) (events : List Nat) (equal : Bool) :
    result c g a events equal = result d f b events equal := by
  have l := projection c g a.handler events equal
  have r := projection d f b.handler events equal
  rw [left] at l
  rw [right] at r
  unfold result
  rw [← l, ← r, traces a b tables events equal]

#print axioms projection
#print axioms checked
end Parity.Panels
