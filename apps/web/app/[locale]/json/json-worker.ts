import type { JsonWorkerRequest, JsonWorkerReply } from "./process-json";

import { processJson } from "./process-json";

self.addEventListener("message", function parseJsonMessage<
  EventType extends MessageEvent<JsonWorkerRequest>,
>(event: Readonly<EventType>) {
  const reply: JsonWorkerReply = {
    id: event.data.id,
    input: event.data.input,
    response: processJson(event.data.input),
  };
  self.postMessage(reply, []);
});

declare const self: Pick<Worker, "postMessage" | "addEventListener" | "removeEventListener">;
