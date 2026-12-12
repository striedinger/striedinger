import type { HashAlgorithm } from "./hash-algorithms";
import type * as HashStreamModule from "./hash-stream";
import type { HashDigests } from "./hash-stream";

export interface HashJobRequest {
  readonly algorithms: readonly HashAlgorithm[];
  readonly file: Blob;
  readonly hmacKey: Uint8Array | null;
}

export type HashJobReply =
  | { readonly type: "progress"; readonly bytesHashed: number }
  | { readonly type: "done"; readonly digests: HashDigests }
  | { readonly type: "failed" };

export function runHashJob<RequestType extends HashJobRequest>(
  request: Readonly<RequestType>,
  onProgress: (bytesHashed: number) => void,
  signal: Readonly<AbortSignal>,
) {
  if (typeof Worker === "undefined") {
    return import("./hash-stream").then(function hashWithoutWorker<
      Props extends typeof HashStreamModule,
    >({ hashBlob }: Readonly<Props>) {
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
    worker.addEventListener("message", function handleReply<
      EventType extends { readonly data: HashJobReply },
    >(event: Readonly<EventType>) {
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
    worker.postMessage(request, []);
  });
}
