function resumeAfterPaint<T>(item: T) {
  return new Promise<T>(function schedule(resolve) {
    setTimeout(function continueBatch() {
      resolve(item);
    }, 0);
  });
}

export async function* processBatch<T>(items: Iterable<T>): AsyncGenerator<T> {
  let deadline = performance.now() + 16;
  for (const item of items) {
    if (performance.now() >= deadline) {
      yield resumeAfterPaint(item);
      deadline = performance.now() + 16;
    } else {
      yield item;
    }
  }
}

export function* range(start: number, end: number, step = 1) {
  if (step === 0) throw new RangeError("A range needs a nonzero step");
  for (let value = start; step > 0 ? value < end : value > end; value += step) yield value;
}
