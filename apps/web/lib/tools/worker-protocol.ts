export interface WorkerRequestMessage<Request> {
  id: number;
  request: Request;
}

export type WorkerReplyMessage<Response> =
  | { id: number; ok: true; response: Response }
  | { id: number; ok: false };

declare const self: Pick<Worker, "postMessage">;

export function createWorkerHandler<Request>(handle: (request: Request) => unknown) {
  return function answerRequest(event: MessageEvent<WorkerRequestMessage<Request>>) {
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
