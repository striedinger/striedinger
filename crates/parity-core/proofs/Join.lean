namespace Parity.Join

def latest : List Nat → Nat
  | [] => 0
  | r :: rs => max r (latest rs)

def resume (extra : Nat) (pending siblings : List Nat) : Nat :=
  match pending.map (fun p => p + 1 + extra) ++ siblings with
  | [] => 1
  | head :: tail => latest (head :: tail) + 2

def predict (pending siblings : List Nat) : Nat :=
  let before := resume 0 pending siblings
  match pending with
  | [] => before
  | _ :: _ => if latest siblings ≤ latest pending + 1 then before + 1 else before

theorem merge (xs ys : List Nat) :
    latest (xs ++ ys) = max (latest xs) (latest ys) := by
  induction xs with
  | nil => exact (Nat.max_eq_right (Nat.zero_le _)).symm
  | cons x xs ih =>
    change max x (latest (xs ++ ys)) = max (max x (latest xs)) (latest ys)
    rw [ih, Nat.max_assoc]

theorem shift (x : Nat) (xs : List Nat) (extra : Nat) :
    latest ((x :: xs).map (fun p => p + 1 + extra)) = latest (x :: xs) + 1 + extra := by
  induction xs generalizing x with
  | nil => exact (Nat.max_eq_left (Nat.zero_le _)).trans (by
      change x + 1 + extra = max x 0 + 1 + extra
      rw [Nat.max_eq_left (Nat.zero_le x)])
  | cons y ys ih =>
    change max (x + 1 + extra) (latest ((y :: ys).map _)) =
      max x (latest (y :: ys)) + 1 + extra
    rw [ih y, Nat.add_max_add_right, Nat.add_max_add_right]

theorem ready (x : Nat) (xs ys : List Nat) (extra : Nat) :
    resume extra (x :: xs) ys = max (latest (x :: xs) + 1 + extra) (latest ys) + 2 := by
  change latest (((x :: xs).map (fun p => p + 1 + extra)) ++ ys) + 2 = _
  rw [merge, shift]

theorem sameForecast (pending siblings : List Nat) :
    resume 1 pending siblings = predict pending siblings := by
  cases pending with
  | nil => rfl
  | cons x xs =>
    unfold predict
    dsimp only
    rw [ready, ready]
    by_cases h : latest siblings ≤ latest (x :: xs) + 1
    · rw [ite_eq_left h, Nat.max_eq_left (Nat.le.step h), Nat.max_eq_left h]
    · rw [ite_eq_right h, Nat.max_eq_right (Nat.lt_of_not_ge h),
          Nat.max_eq_right (Nat.le_of_lt (Nat.lt_of_not_ge h))]

#print axioms sameForecast

end Parity.Join
