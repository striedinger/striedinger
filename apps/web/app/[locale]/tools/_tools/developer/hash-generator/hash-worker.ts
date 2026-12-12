import type { ReadonlyValue } from "../../../../../../lib/values";
import type { HashJobReply, HashJobRequest } from "./hash-job";

import { consumeResult } from "../../../../../../lib/consume-result";
import { type HashDigests, hashBlob } from "./hash-stream";

self.addEventListener("message", function hashFile<
  EventType extends { readonly data: HashJobRequest },
>(event: Readonly<EventType>) {
  const { algorithms, file, hmacKey } = event.data;
  consumeResult(
    hashBlob(file, algorithms, hmacKey, function reportProgress(bytesHashed) {
      self.postMessage({ type: "progress", bytesHashed } satisfies HashJobReply, []);
    }),
    function reportDigests<Digests extends HashDigests>(digests: ReadonlyValue<Digests>) {
      self.postMessage({ type: "done", digests } satisfies HashJobReply, []);
    },
  ).catch(function reportFailure() {
    self.postMessage({ type: "failed" } satisfies HashJobReply, []);
  });
});

declare const self: Pick<Worker, "postMessage" | "addEventListener" | "removeEventListener">;
