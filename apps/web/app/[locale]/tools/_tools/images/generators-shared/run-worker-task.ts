interface WorkerTaskOptions<Progress> {
  readonly onProgress?: (progress: Progress) => void;
  readonly signal?: AbortSignal;
  readonly transfer?: readonly Transferable[];
}

export type WorkerTaskMessage<Result, Progress = never> =
  | { readonly kind: "progress"; readonly progress: Progress }
  | { readonly kind: "result"; readonly result: Result }
  | { readonly kind: "error"; readonly message: string };

export function runWorkerTask<
  Result,
  Progress = never,
  Options extends WorkerTaskOptions<Progress> = WorkerTaskOptions<Progress>,
>(createWorker: () => Worker, request: unknown, options?: Readonly<Options>): Promise<Result> {
  const { onProgress, signal, transfer = [] } = options ?? {};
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
      function receiveMessage(event: { readonly data: WorkerTaskMessage<Result, Progress> }) {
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
    worker.addEventListener("error", function failTask<
      EventType extends ErrorEvent,
    >(event: Readonly<EventType>) {
      finish();
      reject(new Error(event.message || "The worker failed."));
    });
    worker.postMessage(request, [...transfer]);
  });
}

export function isAbortError(error: unknown) {
  return error instanceof DOMException && error.name === "AbortError";
}
