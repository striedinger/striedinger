/// <reference lib="webworker" />

import type { EncodingWorkerReply, EncodingWorkerRequest } from "./worker-messages";

/** Answers each request posted to this worker with the handler's result. */
export function serveWorkerRequests(handle: (request: never) => unknown) {
  self.addEventListener(
    "message",
    function answerRequest(event: MessageEvent<EncodingWorkerRequest<never>>) {
      const { id, request } = event.data;
      let reply: EncodingWorkerReply<unknown>;
      try {
        reply = { id, ok: true, response: handle(request) };
      } catch {
        reply = { id, ok: false };
      }
      self.postMessage(reply);
    },
  );
}
