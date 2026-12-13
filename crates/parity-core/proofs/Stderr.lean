namespace Parity.Stderr

abbrev Units := List UInt16
inductive Sink where
  | warn
  | write (suffix : Units)

variable {State Event Result : Type}

inductive Step (State Event Result : Type) where
  | stop (result : Result)
  | advance (event : Event) (next : State)
  | log (text : Units) (next : State)

inductive Observation (Event : Type) where
  | other (event : Event)
  | warning (argument : Units)
  | stderr (line : Units)

structure Machine (State Event Result : Type) where
  step : State → Step State Event Result
  accept : State → Units → Bool × State

def send (m : Machine State Event Result) (subscribed : Bool)
    (text : Units) (s : State) : Sink → List (Observation Event) × Option Bool × State
  | .warn =>
      let line := text ++ [10]
      let events := if subscribed then [.warning text] else []
      (events ++ [.stderr line], none, (m.accept s line).2)
  | .write suffix =>
      let line := text ++ suffix
      let (ok, next) := m.accept s line
      ([.stderr line], some ok, next)

def run (m : Machine State Event Result) (sink : Sink) (subscribed : Bool)
    (s : State) (trace : List (Observation Event)) : Nat →
    List (Observation Event) × State × Option Result
  | 0 => (trace, s, none)
  | n+1 =>
    match m.step s with
    | .stop result => (trace, s, some result)
    | .advance event next => run m sink subscribed next (trace ++ [.other event]) n
    | .log text next =>
      let (events, _, after) := send m subscribed text next sink
      run m sink subscribed after (trace ++ events) n

def Agreement (a b : Sink) : Prop :=
  ∀ {S E R : Type} (m : Machine S E R) (s : S) (trace : List (Observation E)) (n : Nat),
    run m a false s trace n = run m b false s trace n

theorem verify (suffix : Units) (newline : suffix = [10]) :
    Agreement .warn (.write suffix) := by
  cases newline
  intro S E R m s trace n
  induction n generalizing s trace with
  | zero => rfl
  | succ n ih =>
    rw [run, run]
    cases m.step s with
    | stop => rfl
    | advance event next => exact ih next (trace ++ [.other event])
    | log text next => exact ih (m.accept next (text ++ [10])).2 (trace ++ [.stderr (text ++ [10])])

theorem distinguish (m : Machine State Event Result) (s : State) (text : Units) :
    (send m true text s .warn).1 ≠ (send m true text s (.write [10])).1 := by
  intro h
  have diff : Observation.warning (Event := Event) text = .stderr (text ++ [10]) :=
    congrArg (fun xs => xs.headD (.warning text)) h
  cases diff

#print axioms verify
#print axioms distinguish
end Parity.Stderr
