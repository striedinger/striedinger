export async function consumeResult<Value>(
  pending: PromiseLike<Value>,
  consume: (value: Value) => void | Promise<void>,
  onRejected?: (reason: unknown) => void,
): Promise<void> {
  let value: Value;
  try {
    value = await pending;
  } catch (error) {
    if (!onRejected) throw error;
    onRejected(error);
    return;
  }
  await consume(value);
}
