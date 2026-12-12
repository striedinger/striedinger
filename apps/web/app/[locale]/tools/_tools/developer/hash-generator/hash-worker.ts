import type { HashJobReply, HashJobRequest } from "./hash-job";

import { hashBlob } from "./hash-stream";

self.addEventListener("message", function hashFile(event: MessageEvent<HashJobRequest>) {
  const { algorithms, file, hmacKey } = event.data;
  hashBlob(file, algorithms, hmacKey, function reportProgress(bytesHashed) {
    self.postMessage({ type: "progress", bytesHashed } satisfies HashJobReply, []);
  })
    .then(function reportDigests(digests) {
      self.postMessage({ type: "done", digests } satisfies HashJobReply, []);
      return undefined;
    })
    .catch(function reportFailure() {
      self.postMessage({ type: "failed" } satisfies HashJobReply, []);
    });
});

declare const self: Pick<Worker, "postMessage" | "addEventListener" | "removeEventListener">;
