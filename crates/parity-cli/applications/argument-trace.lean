namespace Parity.PropLinks.Trace

def machine (take stop : Nat) : Machine (List Key) Nat where
  undef := 0
  globalMath s := (s ++ [92], .ok 92)
  add s a b := (s ++ [95], .ok (a + b))
  multiply s a b := (s ++ [93], .ok (a * b))
  divide s a b := (s ++ [94], .ok (a / b))
  strictEqual a b := a == b
  greaterThan s a b := (s ++ [90], .ok (if a > b then 1 else 0))
  computedGet s a b := (s ++ [91,a,b], .ok b)
  segment := id
  toString s v := (s ++ [80,v], if stop == 80 then .error v else .ok v)
  concat a b := a * 10 + b
  globalBoolean s := (s ++ [85], .ok 85)
  method s receiver f vs := (s ++ [86,receiver,f] ++ vs, .ok f)
  allocation s info cells := (s ++ [87,info.name,cells.length], 87)
  allocate s c := (s ++ [c.info.name, c.info.arity], s.length)
  literal := id
  read s slot := (s, .ok (if slot == 1 then take else 0))
  get s _ key := (s ++ [key], if key == stop then .error key else .ok (s.length + 1))
  truth v := v != 0
  boolean b := if b then 1 else 0
  object s _ := (s, .error 0)
  nullish v := v == 0 || v == 99
  globalUndefined s := (s ++ [65], .ok 0)
  array s vs := (s ++ [70] ++ vs, .ok 71)
  call s op vs := (s ++ [op], if op == 42 then .error (vs.headD 0) else .ok (vs.headD 0))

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

def iterators (stop : Nat) : IteratorOps (List Key) Nat where
  readElision := false
  openIterator s v := (s ++ [1, v], if stop == 1 then .error 1 else .ok (7, 8))
  callNext s it method := (s ++ [2, it, method],
    if stop == 2 then .error 2 else .ok (if stop == 12 then 0 else 9))
  isObject v := v == 9
  done s _ := (s ++ [3], if stop == 3 then .error 3 else .ok (if stop == 13 then 42 else 0))
  value s _ := (s ++ [4], if stop == 4 then .error 4 else .ok s.length)
  getReturn s it := (s ++ [5, it], if stop == 5 then .error 5 else
    .ok (if stop == 15 then none else some 10))
  callReturn s it method := (s ++ [6, it, method],
    if stop == 6 then .error 6 else .ok (if stop == 16 then 0 else 9))
  typeError s := (s ++ [90], 91)

def effects (take : Nat) : Effects (List Key) Nat where
  iterator := iterators take
  declare s info := (s ++ [info.name], 88)
  storeSlot s slot v := s ++ [slot, v]
  call0 s _ := (s ++ [10], if take == 2 then .error 10 else .ok take)

def externalStep : Fragments (List Key) Nat := fun a s => (s ++ [a.start], .error 99)

def orderedEffects : List Action := [
  ⟨.effect, 3, 9, .evaluate (.get (.read 0) 12)⟩,
  ⟨.effect, 10, 14, .evaluate (.read 0)⟩,
  ⟨.field, 15, 22, .evaluate (.get (.read 0) 13)⟩]

example : walk (machine 0 0) (effects 0) externalStep [] orderedEffects =
    ([12, 13], .ok .reached) := rfl
example : walk (machine 0 12) (effects 0) externalStep [] orderedEffects =
    ([12], .error 12) := rfl

def path : List Action := [
  ⟨.declaration, 0, 15, .call0 1 0⟩,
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
    read := fun s _ slot => (s ++ [slot], .ok slot)
    globalError := fun s => (s ++ [66], .ok 67)
    construct := fun s ctor msg => (s ++ [ctor], .ok msg) }
  isUndefined v := v == 0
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

def invokeHelper (body : Init.Body) :=
  Init.prepare (machine 0 0) inputs (effects 2) [] []
    [(.linked (7, 8) 1 body, .single)]

def applyTo (op slot : Nat) : Expr := .call op (some (2, op)) (.cons (.read slot) .nil)

example : invokeHelper (.result (applyTo 3 4)) = ([7, 3, 4, 3], .ok [4]) := rfl
example : invokeHelper (.guardError (applyTo 42 4) 40) = ([7, 42, 4, 42], .error 4) := rfl
example : invokeHelper (.guardError (applyTo 3 0) 40) = ([7, 3, 0, 3, 66, 67], .error 40) := rfl
example : invokeHelper (.guardError (applyTo 3 4) 40) = ([7, 3, 4, 3], .ok [4]) := rfl
example : invokeHelper (.result (.logical .nullish (applyTo 3 99) .globalUndefined)) =
    ([7, 3, 99, 3, 65], .ok [0]) := rfl
example : invokeHelper (.result (.logical .nullish (applyTo 3 4) .globalUndefined)) =
    ([7, 3, 4, 3], .ok [4]) := rfl

def fallback : List Action := [⟨.nullish, 12, 20, .evaluate (.read 1)⟩]

def falsyValue : Machine (List Key) Nat :=
  { machine 8 0 with truth := fun _ => false }

example : walk falsyValue (effects 0) externalStep [] fallback = ([], .ok (.bypass 12)) := rfl
example : walk (machine 99 0) (effects 0) externalStep [] fallback = ([], .ok .reached) := rfl
example : walk (machine 0 0) (effects 0) externalStep [] fallback = ([], .ok .reached) := rfl

def ordered : Expr := .call 10 (some (1, 2))
  (.cons (.get (.read 2) 5) (.cons (.array (.cons (.logical .andThen (.read 1)
    (.get (.read 2) 6)) (.cons (.logical .orElse (.read 1) (.get (.read 2) 7)) .nil))) .nil))

def record (take stop : Nat) : Machine (List Key) Nat :=
  { machine take stop with
    read := fun s i => (s ++ [i], if i == stop then .error i else .ok (if i == 1 then take else i))
    get := fun s _ k => (s ++ [k], if k == stop then .error k else .ok k)
    call := fun s f vs => (s ++ [f] ++ vs, .ok f) }

example : eval (record 1 0) [] ordered =
    ([10, 2, 5, 1, 2, 6, 1, 70, 6, 1, 10, 5, 71], .ok 10) := rfl
example : eval (record 0 0) [] ordered =
    ([10, 2, 5, 1, 1, 2, 7, 70, 0, 7, 10, 5, 71], .ok 10) := rfl
example : eval (record 1 10) [] ordered = ([10], .error 10) := rfl
example : eval (record 1 5) [] ordered = ([10, 2, 5], .error 5) := rfl
example : eval (record 1 6) [] ordered = ([10, 2, 5, 1, 2, 6], .error 6) := rfl
example : eval (record 0 7) [] ordered = ([10, 2, 5, 1, 1, 2, 7], .error 7) := rfl
example : Init.prepare (machine 0 0) inputs (effects 2) [] []
    [(.linked (7, 8) 1 (.raise (.literal 88)), .single), (.call (8, 9), .single)] =
    ([7], .error 88) := rfl
example : Init.linked steps = false := rfl
example : Init.withoutCalls path = false := rfl
example : Init.Independent [(.linked (7, 8) 1 (.result (.literal 4)), .single)] (path.drop 1) :=
  Init.independentCalls _ _ rfl rfl

end Parity.PropLinks.Trace

namespace Parity.PropLinks.Trace

def callback (returns : Bool) : Template := ⟨72, 31, 1, returns⟩

def callbackBody : Expr :=
  .call 1 none (.cons (.read 0) (.cons (.get (.read 2) 7) .nil))

def liveCallback (stop : Nat) : Machine (List Key) Nat :=
  { record 1 stop with read := fun s i =>
      (s ++ [i], if i == stop then .error i else .ok (i + s.length)) }

def saved (stop : Nat) (returns : Bool) :=
  close (liveCallback stop) (callback returns) [10, 20] callbackBody

example : eval (liveCallback 10) [] (.closure (callback true) [10, 20] callbackBody) =
    ([72, 1], .ok 0) := rfl
example : eval (liveCallback 10) [72, 1] (.closure (callback true) [10, 20] callbackBody) =
    ([72, 1, 72, 1], .ok 2) := rfl
example : invokeClosure (liveCallback 0) (saved 0 true) [] [4, 66] =
    ([10, 20, 7, 10, 4, 7], .ok 10) := rfl
example : invokeClosure (liveCallback 0) (saved 0 true) [99] [4] =
    ([99, 10, 20, 7, 11, 4, 7], .ok 11) := rfl
example : invokeClosure (liveCallback 0) (saved 0 false) [] [] =
    ([10, 20, 7, 10, 0, 7], .ok 0) := rfl
example : invokeClosure (liveCallback 10) (saved 10 false) [] [4] =
    ([10], .error 10) := rfl
example : invokeClosure (liveCallback 7) (saved 7 false) [] [4] =
    ([10, 20, 7], .error 7) := rfl
example : invokeClosure (machine 0 0) (close (liveCallback 0) (callback false) [42]
    (.call 1 none (.cons (.read 0) .nil))) [] [8] =
    ([42, 42], .error 8) := rfl

example : callbackLayout 1 [10, 20] callbackBody = true := rfl
example : callbackLayout 1 [10] callbackBody = false := rfl
example : callbackLayout 1 [10, 20, 30] callbackBody = false := rfl
example : callbackLayout 1 [10, 10] callbackBody = false := rfl

def handler (a b : Nat) : Config :=
  .put 72 (.closure (callback true) [a,b] callbackBody) .empty

example : covers [(10, 30)] (handler 10 20) (handler 30 40) = false := rfl
example : MappedAgree [(10, 30), (20, 40)] (handler 10 20) (handler 30 40) [72] true :=
  mapped _ _ _ _ _ rfl rfl rfl

end Parity.PropLinks.Trace

namespace Parity.PropLinks.Trace

def routePlan (param localId live : Nat) : Flow.Plan :=
  ⟨[.single], [param], [(live, (8, 9))], [
    ⟨.truthy, 1, 2, .evaluate (.read param)⟩,
    ⟨.declaration, 3, 4, .storeSlot localId (.get (.read param) 5)⟩,
    ⟨.field, 5, 6, .evaluate (.read live)⟩],
    .put 7 (.read localId) (.put 8 (.read live) .empty)⟩

example : Flow.Agree (routePlan 10 20 30) (routePlan 99 41 1) [7] true :=
  Flow.prove _ _ _ _ rfl rfl
example : Flow.compile (routePlan 10 10 30) = none := rfl
example : Flow.compile (routePlan 10 20 10) = none := rfl
example : Flow.compile { routePlan 10 20 30 with path := [
    ⟨.declaration, 3, 4, .storeSlot 20 (.read 20)⟩] } = none := rfl
example : Flow.compile { routePlan 10 20 30 with path := [] } = none := rfl
example : Flow.compile { routePlan 10 20 30 with path := [
    ⟨.declaration, 1, 2, .fragment⟩] } = none := rfl
example : Flow.compile { routePlan 10 20 30 with config := handler 10 40 } = none := rfl

def importedCall (slot : Nat) : Flow.Plan := { routePlan 10 20 30 with path := [
    ⟨.declaration, 3, 4, .call0 20 slot⟩,
    ⟨.effect, 5, 6, .evaluate (.get (.read 20) 6)⟩] }

example : Flow.compile (importedCall 10) = none := rfl
example : Flow.compile (importedCall 20) = none := rfl
example : (Flow.compile (importedCall 30)).map (Flow.run (machine 0 0) inputs (effects 2) [] []) =
    some ([8, 10], .error 10) := rfl
example : (Flow.compile (importedCall 30)).map (Flow.run (machine 0 0) inputs (effects 1) [] []) =
    some ([8, 10, 6, 8], .ok (some [(7, 1), (8, 12)])) := rfl

def simulate (args : List Nat) (stop : Nat) :=
  (Flow.compile (routePlan 10 20 30)).map (Flow.run (machine 0 stop) inputs (effects 0) args [])

example : simulate [] 0 = some ([], .ok none) := rfl
example : simulate [1] 5 = some ([5], .error 5) := rfl
example : simulate [1] 0 = some ([5, 8, 8], .ok (some [(7, 1), (8, 11)])) := rfl

end Parity.PropLinks.Trace
namespace Parity.PropLinks.Trace

def destructure (stop : Nat) (slots : List (Option Nat)) :=
  (iterators stop).bindPattern (machine 0 0) (effects stop).storeSlot [] 42 slots

example : destructure 0 [] = ([1,42,5,7,6,7,10], .ok []) := rfl
example : destructure 0 [some 20,none,some 30] =
    ([1,42,2,7,8,3,4,20,6,2,7,8,3,2,7,8,3,4,30,17,5,7,6,7,10], .ok [6,17]) := rfl
example : destructure 13 [none,some 20,some 30] =
    ([1,42,2,7,8,3,20,0,30,0], .ok [0,0]) := rfl
example : destructure 1 [] = ([1,42], .error 1) := rfl
example : destructure 2 [none] = ([1,42,2,7,8], .error 2) := rfl
example : destructure 12 [some 20] = ([1,42,2,7,8,90], .error 91) := rfl
example : destructure 3 [some 20] = ([1,42,2,7,8,3], .error 3) := rfl
example : destructure 4 [some 20] = ([1,42,2,7,8,3,4], .error 4) := rfl
example : destructure 4 [none] = ([1,42,2,7,8,3,5,7,6,7,10], .ok []) := rfl
example : { iterators 4 with readElision := true }.bindPattern
    (machine 0 0) (effects 4).storeSlot [] 42 [none] = ([1,42,2,7,8,3,4], .error 4) := rfl
example : { iterators 0 with readElision := true }.bindPattern
    (machine 0 0) (effects 0).storeSlot [] 42 [none] = ([1,42,2,7,8,3,4,5,7,6,7,10], .ok []) := rfl
example : destructure 5 [] = ([1,42,5,7], .error 5) := rfl
example : destructure 15 [] = ([1,42,5,7], .ok []) := rfl
example : destructure 6 [] = ([1,42,5,7,6,7,10], .error 6) := rfl
example : destructure 16 [] = ([1,42,5,7,6,7,10,90], .error 91) := rfl

def bindings (a b : Nat) : Flow.Plan :=
  ⟨[.single], [10], [], [
    ⟨.declaration, 20, 25, .hoist 40 ⟨50, 51, 0, true, [(1, .cell b)]⟩⟩,
    ⟨.declaration, 10, 19, .iterate [some a, none, some b] (.read 10)⟩],
    .put 7 (.read b) (.put 8 (.read 40) .empty)⟩

example : Flow.Agree (bindings 20 30) (bindings 30 20) [7] true :=
  Flow.prove _ _ _ _ rfl rfl
example : Flow.compile (bindings 20 20) = none := rfl
example : Flow.compile (bindings 10 20) = none := rfl
example : Flow.compile (bindings 20 40) = none := rfl
example : (Flow.compile (bindings 20 30)).map (Flow.run (machine 0 0) inputs (effects 0) [42] []) =
    some ([50,1,42,2,7,8,3,4,2,7,8,3,2,7,8,3,4,5,7,6,7,10], .ok (some [(7,16),(8,88)])) := rfl
example : (Flow.compile (bindings 20 30)).map (Flow.run (machine 0 0) inputs (effects 6) [42] []) =
    some ([50,1,42,2,7,8,3,4,2,7,8,3,2,7,8,3,4,5,7,6,7,10], .error 6) := rfl

end Parity.PropLinks.Trace
namespace Parity.PropLinks.Trace

def hoisted (i : Nat) (globalTarget : Target) : Declaration :=
  ⟨10, 11, 0, true, [(20, .cell i), (30, globalTarget), (40, .imported 41 42)]⟩

def layout (i : Nat) : Captures.Layout :=
  ⟨5, [(i, 1, 2, 3, 4)], [hoisted i .globalName]⟩

example : Captures.Agree (layout 6) (layout 100) := Captures.prove _ _ rfl rfl
example : Captures.compile { layout 6 with locals := [] } = none := rfl
example : Captures.compile { layout 6 with locals := [(6,1,2,3,4), (7,1,2,3,4)] } = none := rfl
example : Captures.compile { layout 6 with locals := [(6,1,2,3,4), (6,1,3,3,4)] } = none := rfl
example : Captures.compile { layout 6 with functions := [hoisted 6 .globalName, hoisted 6 .globalName] } =
    none := rfl
example : Captures.relocate [4, 7] (hoisted 7 .globalName) =
    some (hoisted 1 .globalName) := rfl
example : Captures.relocate [4, 7] (hoisted 7 (.cell 8)) = none := rfl
example : Flow.compile { bindings 20 30 with path := [
    ⟨.declaration, 3, 10, .hoist 40 (hoisted 99 .globalName)⟩,
    ⟨.declaration, 11, 12, .storeSlot 30 (.read 10)⟩] } = none := rfl
example : Flow.compile { bindings 20 30 with path := [
    ⟨.declaration, 3, 10, .hoist 40 (hoisted 30 .globalName)⟩,
    ⟨.declaration, 11, 12, .storeSlot 30 (.read 30)⟩] } = none := rfl

end Parity.PropLinks.Trace

namespace Parity.PropLinks.Trace

def compared (op : Binary) : Expr := .binary op (.read 2) (.read 1)
example : eval (record 2 0) [] (compared .strictEqual) = ([2,1],.ok 1) := rfl
example : eval (record 2 0) [] (compared .strictNotEqual) = ([2,1],.ok 0) := rfl
example : eval (record 2 2) [] (compared .strictEqual) = ([2],.error 2) := rfl
example : eval (record 2 1) [] (compared .strictNotEqual) = ([2,1],.error 1) := rfl
example : eval (record 3 0) [] (compared .computedGet) = ([2,1,91,2,3],.ok 3) := rfl
example : eval (record 3 1) [] (compared .computedGet) = ([2,1],.error 1) := rfl
example : eval (record 0 7) [] (.optionalGet (.read 1) 7) = ([1],.ok 0) := rfl
example : eval (record 5 7) [] (.optionalGet (.read 1) 7) = ([1,7],.error 7) := rfl
example : eval (record 0 1) [] (.optionalGet (.read 1) 7) = ([1],.error 1) := rfl

def templateText : Expr := .interpolate (.interpolate (.segment 1) (.read 2) 3) (.read 4) 5
example : eval (record 0 0) [] templateText = ([2,80,2,4,80,4],.ok 12345) := rfl
example : eval (record 0 80) [] templateText = ([2,80,2],.error 2) := rfl
example : eval (record 0 4) [] templateText = ([2,80,2,4],.error 4) := rfl

def invokeMethod : Expr := .method (.read 2) 3 (.cons (.read 4) (.cons (.read 5) .nil))
example : eval (record 1 0) [] invokeMethod = ([2,3,4,5,86,2,3,4,5],.ok 3) := rfl
example : eval (record 1 3) [] invokeMethod = ([2,3],.error 3) := rfl
example : eval (record 1 4) [] invokeMethod = ([2,3,4],.error 4) := rfl
example : eval (record 1 0) [] (.applyValue .globalBoolean (.cons (.read 2) .nil)) =
    ([85,2,85,2],.ok 85) := rfl
example : eval (record 1 2) [] (.allocation ⟨6,8,0,false,true,[]⟩ [2,3]) =
    ([87,6,2],.ok 87) := rfl
example : eval (record 1 0) [] (.method .globalMath 9 (.cons (compared .multiply) .nil)) =
    ([92,9,2,1,93,86,92,9,2],.ok 9) := rfl

end Parity.PropLinks.Trace
