interface WorkerRequestEnvelope<Request> {
  id: number;
  request: Request;
}

type WorkerReplyEnvelope<Response> =
  | { error: string; id: number }
  | { id: number; response: Response };

/** Runs requests in a module worker, or on the main thread where workers or offscreen canvases are missing. */
export interface WorkerRunner<Request, Response> {
  dispose: () => void;
  run: (request: Request) => Promise<Response>;
}

/**
 * Sends each request to a lazily started worker and resolves with its reply. `fallback` does the
 * same work on the main thread for browsers without `Worker` or `OffscreenCanvas`.
 */
export function createWorkerRunner<Request, Response>(
  createWorker: () => Worker,
  fallback: (request: Request) => Promise<Response>,
): WorkerRunner<Request, Response> {
  let worker: Worker | null = null;
  let nextId = 1;
  const pending = new Map<
    number,
    { reject: (error: Error) => void; resolve: (response: Response) => void }
  >();

  function startWorker() {
    const started = createWorker();
    started.addEventListener(
      "message",
      function receiveReply(event: MessageEvent<WorkerReplyEnvelope<Response>>) {
        const handlers = pending.get(event.data.id);
        if (!handlers) return;
        pending.delete(event.data.id);
        if ("error" in event.data) handlers.reject(new Error(event.data.error));
        else handlers.resolve(event.data.response);
      },
    );
    started.addEventListener("error", function failPending() {
      for (const handlers of pending.values()) handlers.reject(new Error("The worker failed."));
      pending.clear();
      started.terminate();
      if (worker === started) worker = null;
    });
    return started;
  }

  return {
    run(request) {
      if (typeof Worker === "undefined" || typeof OffscreenCanvas === "undefined") {
        return fallback(request);
      }
      worker ??= startWorker();
      const id = nextId;
      nextId += 1;
      const activeWorker = worker;
      return new Promise(function sendRequest(resolve, reject) {
        pending.set(id, { reject, resolve });
        const envelope: WorkerRequestEnvelope<Request> = { id, request };
        activeWorker.postMessage(envelope);
      });
    },
    dispose() {
      worker?.terminate();
      worker = null;
      for (const handlers of pending.values()) handlers.reject(new Error("Cancelled"));
      pending.clear();
    },
  };
}

function transferNothing(): Transferable[] {
  return [];
}

/** Answers requests inside a worker module with `handle`, transferring the buffers it lists. */
export function serveWorkerRequests<Response>(
  handle: (request: never) => Promise<Response>,
  getTransfer: (response: Response) => Transferable[] = transferNothing,
) {
  self.addEventListener(
    "message",
    function answerRequest(event: MessageEvent<WorkerRequestEnvelope<never>>) {
      const { id, request } = event.data;
      handle(request)
        .then(function postResponse(response) {
          const reply: WorkerReplyEnvelope<Response> = { id, response };
          self.postMessage(reply, { transfer: getTransfer(response) });
          return undefined;
        })
        .catch(function postError(error: unknown) {
          const reply: WorkerReplyEnvelope<Response> = {
            error: error instanceof Error ? error.message : String(error),
            id,
          };
          self.postMessage(reply);
        });
    },
  );
}
