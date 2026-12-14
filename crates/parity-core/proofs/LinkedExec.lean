namespace Parity.LinkedExec
structure Field where
  value : String
  writable : Bool
  enumerable : Bool
  configurable : Bool

abbrev Properties := String → Option Field

def singleton (key : String) : Properties :=
  fun name => if name = key then some ⟨"a", true, true, true⟩ else none

def get {Result : Type} (props : Properties) (name : String)
    (own : String → Result) (inherited : String → Result) : Result :=
  match props name with
  | some field => own field.value
  | none => inherited name

theorem dataDescriptor (key : String) :
    singleton key key = some ⟨"a", true, true, true⟩ := by
  unfold singleton
  split
  · rfl
  · next h => exact False.elim (h rfl)

theorem ownRead {Result : Type} (key : String) (own inherited : String → Result) :
    get (singleton key) key own inherited = own "a" := by
  unfold get
  rw [dataDescriptor]

theorem otherRead {Result : Type} (key name : String) (other : name ≠ key)
    (own inherited : String → Result) :
    get (singleton key) name own inherited = inherited name := by
  have missing : singleton key name = none := by
    unfold singleton
    split
    · next h => exact False.elim (other h)
    · rfl
  unfold get
  rw [missing]

#print axioms dataDescriptor
#print axioms ownRead
#print axioms otherRead


inductive Completion where
  | normal
  | otherThrow
  | token (unicode : Bool)

def finish (body cleanup : Completion) : Completion :=
  match cleanup with
  | .normal => body
  | .otherThrow => .otherThrow
  | .token bit => .token bit

theorem normalFinally (body : Completion) : finish body .normal = body := rfl

theorem replaced (bit : Bool) : finish (.token bit) .otherThrow ≠ .token bit := by
  intro eq
  cases eq

def terminal : List (Option Bool) → Option Bool
  | [] => none
  | head :: tail => match tail with
    | [] => head
    | _ :: _ => none

def select : List Bool → List (Option Bool) → Option Bool
  | [] => terminal
  | b :: bs => fun reads => match reads with
    | [] => none
    | none :: _ => none
    | some current :: rest =>
      if current = b then select bs rest else none

def record (prior : List Bool) (bit : Bool) :=
  (prior ++ [bit]).map some

theorem exactTrace (prior : List Bool) (reads : List (Option Bool)) (bit : Bool) :
    select prior reads = some bit ↔ reads = record prior bit := by
  induction prior generalizing reads with
  | nil =>
    cases reads with
    | nil => constructor <;> intro h <;> cases h
    | cons head tail =>
      cases head with
      | none => cases tail <;> constructor <;> intro h <;> cases h
      | some b =>
        cases tail with
        | nil =>
          constructor
          · intro h
            cases Option.some.inj h
            rfl
          · intro h
            cases h
            rfl
        | cons => constructor <;> intro h <;> cases h
  | cons b bs ih =>
    cases reads with
    | nil => constructor <;> intro h <;> cases h
    | cons head tail =>
      cases head with
      | none => constructor <;> intro h <;> cases h
      | some x =>
        constructor
        · intro h
          change (if x = b then select bs tail else none) = some bit at h
          split at h
          · next eq =>
            cases eq
            cases (ih tail).mp h
            rfl
          · cases h
        · intro h
          cases h
          cases b <;> exact (ih _).mpr rfl

structure Observation where
  reads : List (Option Bool)
  escaped : Completion
  accepted : Bool

variable (prior : List Bool)

def observes (o : Observation) (bit : Bool) : Prop :=
  select prior o.reads = some bit ∧ o.escaped = .token bit ∧ o.accepted = true

def confirms (pair : Bool → Observation) (bit : Bool) : Prop :=
  observes prior (pair false) bit ∧ observes prior (pair true) (!bit)

theorem separates (pair : Bool → Observation) (bit : Bool) (h : confirms prior pair bit) :
    (pair false).escaped ≠ (pair true).escaped := by
  intro eq
  have same := Completion.token.inj (h.1.2.1.symm.trans (eq.trans h.2.2.1))
  cases bit <;> cases same

theorem crossed (runs : Bool → Bool → Bool → Observation) (bit : Bool)
    (confirmed : ∀ graph audit, confirms prior (runs graph audit) bit) :
    (∀ graph audit, (runs graph audit false).escaped ≠ (runs graph audit true).escaped) ∧
    (∀ graph audit root, (runs graph audit root).escaped = (runs false false root).escaped) ∧
    (∀ graph audit root, (runs graph audit root).reads =
      record prior (if root then !bit else bit)) := by
  refine ⟨fun g a => separates _ _ _ (confirmed g a), ?_, ?_⟩
  · intro g a root
    cases root
    · exact (confirmed g a).1.2.1.trans (confirmed false false).1.2.1.symm
    · exact (confirmed g a).2.2.1.trans (confirmed false false).2.2.1.symm
  · intro g a root
    cases root
    · exact (exactTrace _ _ _).mp (confirmed g a).1.1
    · exact (exactTrace _ _ _).mp (confirmed g a).2.1

theorem caught (o : Observation) (bit : Bool) (h : o.escaped = .normal) :
    ¬ observes prior o bit := by
  intro observed
  cases h.symm.trans observed.2.1

#print axioms normalFinally
#print axioms replaced
#print axioms exactTrace
#print axioms separates
#print axioms crossed
#print axioms caught
end Parity.LinkedExec
