interface WorkerTaskOptions<Progress> {
  onProgress?: (progress: Progress) => void;
  signal?: AbortSignal;
  transfer?: Transferable[];
}

export type WorkerTaskMessage<Result, Progress = never> =
  | { kind: "progress"; progress: Progress }
  | { kind: "result"; result: Result }
  | { kind: "error"; message: string };

export function runWorkerTask<Result, Progress = never>(
  createWorker: () => Worker,
  request: unknown,
  { onProgress, signal, transfer = [] }: WorkerTaskOptions<Progress> = {},
): Promise<Result> {
  return new Promise(function runTask(resolve, reject) {
    if (signal?.aborted ?? false) {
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

export function isAbortError(error: unknown) {
  return error instanceof DOMException && error.name === "AbortError";
}
