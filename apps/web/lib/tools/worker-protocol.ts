export interface WorkerRequestMessage<Request> {
  readonly id: number;
  readonly request: Request;
}

export type WorkerReplyMessage<Response> =
  | { readonly id: number; readonly ok: true; readonly response: Response }
  | { readonly id: number; readonly ok: false };

declare const self: Pick<Worker, "postMessage">;

export function createWorkerHandler<Request>(handle: (request: Request) => unknown) {
  return function answerRequest(event: { readonly data: WorkerRequestMessage<Request> }) {
    const { id, request } = event.data;
    let reply: WorkerReplyMessage<unknown>;
    try {
      reply = { id, ok: true, response: handle(request) };
    } catch {
      reply = { id, ok: false };
    }
    self.postMessage(reply, []);
  };
}
