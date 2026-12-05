interface WorkerTaskOptions<Progress> {
  onProgress?: (progress: Progress) => void;
  signal?: AbortSignal;
  transfer?: Transferable[];
}

/** A worker's reply: progress while it works, then a result or an error. */
export type WorkerTaskMessage<Result, Progress = never> =
  | { kind: "progress"; progress: Progress }
  | { kind: "result"; result: Result }
  | { kind: "error"; message: string };

/**
 * Runs one job in a dedicated worker and ends the worker when the job settles or is aborted,
 * so a cancelled job stops using the CPU at once.
 */
export function runWorkerTask<Result, Progress = never>(
  createWorker: () => Worker,
  request: unknown,
  { onProgress, signal, transfer = [] }: WorkerTaskOptions<Progress> = {},
): Promise<Result> {
  return new Promise(function runTask(resolve, reject) {
    if (signal?.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const worker = createWorker();
    function finish() {
      worker.terminate();
      signal?.removeEventListener("abort", abort);
    }
    function abort() {
      finish();
      reject(new DOMException("Aborted", "AbortError"));
    }
    signal?.addEventListener("abort", abort);
    worker.addEventListener(
      "message",
      function receiveMessage(event: MessageEvent<WorkerTaskMessage<Result, Progress>>) {
        const message = event.data;
        if (message.kind === "progress") {
          onProgress?.(message.progress);
          return;
        }
        finish();
        if (message.kind === "result") resolve(message.result);
        else reject(new Error(message.message));
      },
    );
    worker.addEventListener("error", function failTask(event) {
      finish();
      reject(new Error(event.message || "The worker failed."));
    });
    worker.postMessage(request, transfer);
  });
}

/** Tells whether an error came from aborting a task, which is not worth showing. */
export function isAbortError(error: unknown) {
  return error instanceof DOMException && error.name === "AbortError";
}
