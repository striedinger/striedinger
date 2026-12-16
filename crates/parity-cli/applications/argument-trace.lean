namespace Parity.PropLinks.Trace

def machine (take stop : Nat) : Machine (List Key) Nat where
  literal := id
  read s slot := (s, .ok (if slot == 1 then take else 0))
  get s _ key := (s ++ [key], if key == stop then .error key else .ok (s.length + 1))
  truth v := v != 0
  boolean b := if b then 1 else 0
  object s _ := (s, .error 0)
  jsx s _ _ _ := (s, .error 0)

def spread : Config := .put 5 (.get (.read 0) 5)
  (.branch (.read 1)
    (.put 6 (.get (.read 0) 6) (.put 7 (.get (.read 0) 7) .empty))
    .empty (.put 8 (.get (.read 0) 8) .empty))

example : build (machine 0 6) [] spread =
    ([5, 8], .ok [(5, 1), (8, 2)]) := rfl
example : build (machine 1 0) [] spread =
    ([5, 6, 7, 8], .ok [(5, 1), (6, 2), (7, 3), (8, 4)]) := rfl
example : build (machine 1 5) [] spread = ([5], .error 5) := rfl
example : build (machine 1 6) [] spread = ([5, 6], .error 6) := rfl
example : build (machine 1 7) [] spread = ([5, 6, 7], .error 7) := rfl
example : build (machine 0 8) [] spread = ([5, 8], .error 8) := rfl
example : allKeys (.branch (.read 1) .empty (.put 0 (.literal 7) .empty) .empty) valid = false := rfl
example : allKeys (.put 5 (.read 0) spread) valid = false := rfl

end Parity.PropLinks.Trace

namespace Parity.PropLinks.Trace

def effects (take : Nat) : Effects (List Key) Nat where
  storeSlot s slot v := s ++ [slot, v]
  call0 s _ := (s ++ [10], if take == 2 then .error 10 else .ok take)

def externalStep : Fragments (List Key) Nat := fun a s => (s ++ [a.start], .error 99)

def path : List Action := [
  ⟨.declaration, 0, 15, .call0 1 (.read 0)⟩,
  ⟨.falsy, 16, 19, .evaluate (.negate (.read 1))⟩,
  ⟨.field, 20, 25, .evaluate (.get (.read 0) 11)⟩,
  ⟨.truthy, 26, 30, .evaluate (.read 1)⟩]

example : closed path = true := rfl
example : walk (machine 0 0) (effects 0) externalStep [] path =
    ([10, 1, 0], .ok (.bypass 16)) := rfl
example : walk (machine 1 0) (effects 1) externalStep [] path =
    ([10, 1, 1, 11], .ok .reached) := rfl
example : walk (machine 1 11) (effects 1) externalStep [] path =
    ([10, 1, 1, 11], .error 11) := rfl
example : walk (machine 1 0) (effects 2) externalStep [] path =
    ([10], .error 10) := rfl
example : closed (⟨.element, 3, 8, .fragment⟩ :: path) = false := rfl
example : follow (walk (machine 1 0) (effects 1) externalStep []
    (⟨.element, 3, 8, .fragment⟩ :: path)) (fun s => build (machine 1 0) s spread) =
    ([3], .error 99) := rfl

end Parity.PropLinks.Trace

namespace Parity.PropLinks.Trace

def moved := renameConfig (fun k => k + 9) spread

example : covers [(0,9),(1,10)] spread moved = true := rfl
example : covers [(0,9)] spread moved = false := rfl
example : covers [(0,9),(1,9)] spread moved = false := rfl
example : covers [(0,9),(0,10)] spread moved = false := rfl
example : covers [(0,9),(1,10),(2,11)] spread moved = false := rfl
example : MappedAgree [(0,9),(1,10)] spread moved [5] true :=
  mapped _ _ _ _ _ rfl rfl rfl
example : build (remap (machine 1 6) (original [(0,9),(1,10)])) [] moved =
    ([5, 6], .error 6) := rfl
example : build (remap (machine 1 6) (original [(1,9),(0,10)])) [] moved =
    ([5, 8], .ok [(5, 1), (8, 2)]) := rfl

end Parity.PropLinks.Trace
namespace Parity.PropLinks.Trace

def inputs : Init.Inputs (List Key) Nat where
  external := {
    read := fun s mod op => (s ++ [mod], .ok op.2)
    capture := fun s _ slot => (s ++ [slot], .ok slot)
    call1 := fun s op v => (s ++ [op], if op == 42 then .error v else .ok v)
    globalUndefined := fun s => (s ++ [65], .ok 0)
    globalError := fun s => (s ++ [66], .ok 67)
    construct := fun s ctor msg => (s ++ [ctor], .ok msg) }
  undef := 0
  isUndefined v := v == 0
  nullish v := v == 0 || v == 99
  typeError s := (s ++ [90], 91)
  live s name := (s ++ [name.1], .ok (s.length + name.2))

def steps : Init.Steps := [
  (.argument 0, .record [(5, none), (5, none)]),
  (.argument 1, .single),
  (.call (8, 9), .record [(7, none)])]

example : Init.prepare (machine 0 0) inputs (effects 1) [] [] steps =
    ([90], .error 91) := rfl
example : Init.prepare (machine 0 0) inputs (effects 1) [99] [] steps =
    ([90], .error 91) := rfl
example : Init.prepare (machine 0 5) inputs (effects 1) [1] [] steps =
    ([5], .error 5) := rfl
example : Init.prepare (machine 0 0) inputs (effects 2) [1] [] steps =
    ([5, 5, 8, 10], .error 10) := rfl
example : Init.prepare (machine 0 0) inputs (effects 0) [1] [] steps =
    ([5, 5, 8, 10, 90], .error 91) := rfl
example : Init.prepare (machine 0 0) inputs (effects 1) [1] [] steps =
    ([5, 5, 8, 10, 7], .ok [1, 2, 0, 5]) := rfl
example : Init.bind { machine 0 0 with get := fun s _ k => (s ++ [k], .ok k) }
    inputs [] 1 (.record [(0, some 42), (99, some 42)]) =
    ([0, 99], .ok [42, 99]) := rfl
example : Init.addressed steps [] [4, 6, 7] .empty = false := rfl
example : Init.addressed steps [] [4, 6, 7, 4] .empty = false := rfl
example : Init.addressed steps [] [4, 6, 7, 8] (.put 9 (.read 0) .empty) = false := rfl

def frame := Init.environment (machine 0 0) inputs [(8, 9)] [42]

example : build frame [] (.put 5 (.read 1) (.put 6 (.read 0) (.put 7 (.read 1) .empty))) =
    ([8, 8], .ok [(5, 9), (6, 42), (7, 10)]) := rfl

end Parity.PropLinks.Trace
namespace Parity.PropLinks.Trace

def invokeHelper (slot op : Nat) (finish : Init.Finish) :=
  Init.prepare (machine 0 0) inputs (effects 2) [] []
    [(.linked (7, 8) (.forward 1 (2, op) slot finish), .single)]

example : invokeHelper 4 3 .direct = ([7, 1, 4, 3], .ok [4]) := rfl
example : invokeHelper 4 42 (.guardError 40) = ([7, 1, 4, 42], .error 4) := rfl
example : invokeHelper 0 3 (.guardError 40) = ([7, 1, 0, 3, 66, 67], .error 40) := rfl
example : invokeHelper 4 3 (.guardError 40) = ([7, 1, 4, 3], .ok [4]) := rfl
example : invokeHelper 99 3 .nullishFallback = ([7, 1, 99, 3, 65], .ok [0]) := rfl
example : invokeHelper 4 3 .nullishFallback = ([7, 1, 4, 3], .ok [4]) := rfl
example : Init.prepare (machine 0 0) inputs (effects 2) [] []
    [(.linked (7, 8) (.raise (.literal 88)), .single), (.call (8, 9), .single)] =
    ([7], .error 88) := rfl
example : Init.linked steps = false := rfl
example : Init.withoutCalls path = false := rfl
example : Init.Independent [(.linked (7, 8) (.result (.literal 4)), .single)] (path.drop 1) :=
  Init.independentCalls _ _ rfl rfl

end Parity.PropLinks.Trace
