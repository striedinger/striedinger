import type { HashAlgorithm } from "./hash-algorithms";
import type { HashDigests } from "./hash-stream";

export interface HashJobRequest {
  algorithms: readonly HashAlgorithm[];
  file: Blob;
  hmacKey: Uint8Array | null;
}

export type HashJobReply =
  | { type: "progress"; bytesHashed: number }
  | { type: "done"; digests: HashDigests }
  | { type: "failed" };

/**
 * Hashes a file in its own worker so large files never block the page; aborting stops the
 * worker. Without workers it hashes on the main thread.
 */
export function runHashJob(
  request: HashJobRequest,
  onProgress: (bytesHashed: number) => void,
  signal: AbortSignal,
) {
  if (typeof Worker === "undefined") {
    return import("./hash-stream").then(function hashWithoutWorker({ hashBlob }) {
      return hashBlob(request.file, request.algorithms, request.hmacKey, onProgress);
    });
  }
  return new Promise<HashDigests>(function startWorker(resolve, reject) {
    const worker = new Worker(new URL("./hash-worker.ts", import.meta.url), { type: "module" });
    function stop() {
      worker.terminate();
      reject(new DOMException("Aborted", "AbortError"));
    }
    signal.addEventListener("abort", stop, { once: true });
    worker.addEventListener("message", function handleReply(event: MessageEvent<HashJobReply>) {
      const reply = event.data;
      if (reply.type === "progress") {
        onProgress(reply.bytesHashed);
        return;
      }
      signal.removeEventListener("abort", stop);
      worker.terminate();
      if (reply.type === "done") resolve(reply.digests);
      else reject(new Error("Hashing failed"));
    });
    worker.addEventListener("error", function handleError() {
      signal.removeEventListener("abort", stop);
      worker.terminate();
      reject(new Error("Hashing failed"));
    });
    worker.postMessage(request);
  });
}
