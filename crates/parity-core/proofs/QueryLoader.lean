namespace Parity.QueryLoader

variable {Query State Request Reply Value Error : Type}

inductive Outcome (Value Error : Type) where
  | pending
  | reject (e : Error)
  | resolve (v : Value)

inductive Step (State Request Reply Value Error : Type) where
  | finish (result : Outcome Value Error)
  | send (request : Request) (resume : Outcome Reply Error → State)

structure Machine (State Request Reply Value Error : Type) where
  next : State → Step State Request Reply Value Error

abbrev Observation (Request Value Error : Type) := List Request × Option (Outcome Value Error)

def run (machine : Machine State Request Reply Value Error)
    (state : State) (answers : List (Outcome Reply Error)) : Observation Request Value Error :=
  match machine.next state with
  | .finish result => ([], some result)
  | .send request resume =>
    match answers with
    | [] => ([request], none)
    | answer :: rest =>
      let tail := run machine (resume answer) rest
      (request :: tail.1, tail.2)

variable {Left Right : Type} (a : Machine Left Request Reply Value Error)
    (b : Machine Right Request Reply Value Error) (rel : Left → Right → Prop)

inductive Agree (rel : Left → Right → Prop) :
    Step Left Request Reply Value Error → Step Right Request Reply Value Error → Prop where
  | finish (out : Outcome Value Error) : Agree rel (.finish out) (.finish out)
  | send (req : Request) (l : Outcome Reply Error → Left) (r : Outcome Reply Error → Right)
      (h : ∀ answer, rel (l answer) (r answer)) : Agree rel (.send req l) (.send req r)

theorem simulate
    (step : ∀ x y, rel x y → Agree rel (a.next x) (b.next y))
    (x : Left) (y : Right) (start : rel x y) (answers : List (Outcome Reply Error)) :
    run a x answers = run b y answers := by
  induction answers generalizing x y with
  | nil =>
    rw [run, run]
    have h := step x y start
    generalize a.next x = u, b.next y = v at h ⊢
    cases h <;> rfl
  | cons answer rest ih =>
    rw [run, run]
    have h := step x y start
    generalize a.next x = u, b.next y = v at h ⊢
    cases h with
    | finish => rfl
    | send req l r related =>
      exact congrArg (fun tail : Observation Request Value Error => (req :: tail.1, tail.2))
        (ih (l answer) (r answer) (related answer))

def load (machine : Machine State Request Reply Value Error) (start : Query → State)
    (input : Outcome Query Error) (answers : List (Outcome Reply Error)) :
    Observation Request Value Error :=
  match input with
  | .pending => ([], some .pending)
  | .reject e => ([], some (.reject e))
  | .resolve q => run machine (start q) answers

theorem sameTrace
    (step : ∀ x y, rel x y → Agree rel (a.next x) (b.next y))
    (left : Query → Left) (right : Query → Right) (client : ∀ q, rel (left q) (right q))
    (input : Outcome Query Error) (answers : List (Outcome Reply Error)) :
    load a left input answers = load b right input answers := by
  cases input with
  | pending => rfl
  | reject _ => rfl
  | resolve q => exact simulate a b rel step _ _ (client q) answers

#print axioms sameTrace
end Parity.QueryLoader
