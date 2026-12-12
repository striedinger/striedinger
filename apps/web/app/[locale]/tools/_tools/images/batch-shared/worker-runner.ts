import { consumeResult } from "../../../../../../lib/consume-result";
interface WorkerRequestEnvelope<Request> {
  readonly id: number;
  readonly request: Request;
}

type WorkerReplyEnvelope<Response> =
  | { readonly error: string; readonly id: number }
  | { readonly id: number; readonly response: Response };

export interface WorkerRunner<Request, Response> {
  readonly dispose: () => void;
  readonly run: (request: Request) => Promise<Response>;
}

export function createWorkerRunner<Request, Response>(
  createWorker: () => Worker,
  fallback: (request: Request) => Promise<Response>,
): WorkerRunner<Request, Response> {
  let worker: Worker | null = null;
  let nextId = 1;
  const pending = new Map<
    number,
    {
      readonly reject: (error: Readonly<Error>) => void;
      readonly resolve: (response: Response) => void;
    }
  >();

  function startWorker() {
    const started = createWorker();
    started.addEventListener("message", function receiveReply<
      EventType extends MessageEvent<WorkerReplyEnvelope<Response>>,
    >(event: Readonly<EventType>) {
      const handlers = pending.get(event.data.id);
      if (!handlers) return;
      pending.delete(event.data.id);
      if ("error" in event.data) handlers.reject(new Error(event.data.error));
      else handlers.resolve(event.data.response);
    });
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
        activeWorker.postMessage(envelope, []);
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

export function serveWorkerRequests<Response>(
  handle: (request: never) => Promise<Response>,
  getTransfer: (response: Response) => Transferable[] = transferNothing,
) {
  self.addEventListener(
    "message",
    function answerRequest(event: { readonly data: WorkerRequestEnvelope<never> }) {
      const { id, request } = event.data;
      consumeResult(handle(request), function postResponse(response) {
        const reply: WorkerReplyEnvelope<Response> = { id, response };
        self.postMessage(reply, { transfer: getTransfer(response) });
      }).catch(function postError(error: unknown) {
        const reply: WorkerReplyEnvelope<Response> = {
          error: error instanceof Error ? error.message : String(error),
          id,
        };
        self.postMessage(reply, []);
      });
    },
  );
}

declare const self: Pick<Worker, "postMessage" | "addEventListener">;
