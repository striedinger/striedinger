/// <reference lib="webworker" />

import type { WorkerReplyMessage, WorkerRequestMessage } from "./worker-protocol";

/** Answers each request posted to this worker with the handler's result. */
export function serveWorkerRequests(handle: (request: never) => unknown) {
  self.addEventListener(
    "message",
    function answerRequest(event: MessageEvent<WorkerRequestMessage>) {
      const { id, request } = event.data;
      let reply: WorkerReplyMessage<unknown>;
      try {
        reply = { id, ok: true, response: handle(JSON.parse(request) as never) };
      } catch {
        reply = { id, ok: false };
      }
      self.postMessage(reply);
    },
  );
}
