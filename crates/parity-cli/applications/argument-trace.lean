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
