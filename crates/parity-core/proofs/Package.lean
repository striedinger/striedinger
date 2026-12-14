namespace Parity.Package

inductive Result (State Error Trace : Type) where
  | normal (state : State)
  | abrupt (state : State) (error : Error)
  | diverges (events : Trace)

variable {A B E T : Type}

inductive Correspond (rel : A → B → Prop) : Result A E T → Result B E T → Prop where
  | normal {a b} (h : rel a b) : Correspond rel (.normal a) (.normal b)
  | abrupt {a b} (h : rel a b) (e : E) : Correspond rel (.abrupt a e) (.abrupt b e)
  | diverges (t : T) : Correspond rel (.diverges t) (.diverges t)

abbrev Action (S E T : Type) := Nat → S → Result S E T

def execute (step : Action A E T) : List Nat → Result A E T → Result A E T
  | [], s => s
  | i :: rest, .normal a => execute step rest (step i a)
  | _ :: _, .abrupt a e => .abrupt a e
  | _ :: _, .diverges t => .diverges t

inductive Aligned (pair : Nat → Nat → Prop) : List Nat → List Nat → Prop where
  | done : Aligned pair [] []
  | next {i j xs ys} (edge : pair i j) (rest : Aligned pair xs ys) :
      Aligned pair (i :: xs) (j :: ys)

def Simulation (rel : A → B → Prop) (pair : Nat → Nat → Prop)
    (left : Action A E T) (right : Action B E T) :=
  ∀ i j, pair i j → ∀ a b, rel a b → Correspond rel (left i a) (right j b)

theorem transfer (rel : A → B → Prop) (pair : Nat → Nat → Prop)
    (left : Action A E T) (right : Action B E T)
    (step : Simulation rel pair left right)
    (xs ys : List Nat) (order : Aligned pair xs ys)
    (a : Result A E T) (b : Result B E T) (initial : Correspond rel a b) :
    Correspond rel (execute left xs a) (execute right ys b) := by
  induction order generalizing a b with
  | done => exact initial
  | next edge _ ih =>
    cases initial with
    | normal h => exact ih _ _ (step _ _ edge _ _ h)
    | abrupt h e => exact Correspond.abrupt h e
    | diverges t => exact Correspond.diverges t

def observe {O : Type} (view : A → O) : Result A E T → Result O E T
  | .normal a => .normal (view a)
  | .abrupt a e => .abrupt (view a) e
  | .diverges t => .diverges t

theorem entries {Key O : Type} (rel : A → B → Prop) (pair : Nat → Nat → Prop)
    (left : Action A E T) (right : Action B E T)
    (step : Simulation rel pair left right)
    (xs ys : Key → List Nat) (order : ∀ key, Aligned pair (xs key) (ys key))
    (first : Key → A → O) (second : Key → B → O)
    (agree : ∀ key a b, rel a b → first key a = second key b)
    (a : A) (b : B) (initial : rel a b) (key : Key) :
    observe (first key) (execute left (xs key) (.normal a)) =
    observe (second key) (execute right (ys key) (.normal b)) := by
  have h := transfer rel pair left right step _ _ (order key) _ _ (.normal initial)
  generalize execute left (xs key) (.normal a) = x at h ⊢
  generalize execute right (ys key) (.normal b) = y at h ⊢
  cases h with
  | normal same => exact congrArg Result.normal (agree key _ _ same)
  | abrupt same e => exact congrArg (fun v => Result.abrupt v e) (agree key _ _ same)
  | diverges _ => rfl

end Parity.Package

#print axioms Parity.Package.transfer
#print axioms Parity.Package.entries
