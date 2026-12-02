interface ImageWorkerRequest<Request> {
  id: number;
  image: ImageData;
  request: Request;
}

type ImageWorkerReply = { id: number; image: ImageData } | { error: string; id: number };

type ProcessImage<Request> = (image: ImageData, request: Request) => ImageData;

/** Answers image requests inside a worker with a pure pixel function. */
export function serveImageRequests<Request>(processImage: ProcessImage<Request>) {
  const scope = self as unknown as DedicatedWorkerGlobalScope;
  scope.addEventListener(
    "message",
    function handleImageRequest(event: MessageEvent<ImageWorkerRequest<Request>>) {
      const { id, image, request } = event.data;
      try {
        const result = processImage(image, request);
        const reply: ImageWorkerReply = { id, image: result };
        scope.postMessage(reply, [result.data.buffer]);
      } catch (error) {
        const reply: ImageWorkerReply = {
          id,
          error: error instanceof Error ? error.message : "The image could not be processed.",
        };
        scope.postMessage(reply);
      }
    },
  );
}

interface ImageWorkerClient<Request> {
  /** Processes a copy of the image, so the caller's pixels stay usable. */
  process: (image: ImageData, request: Request) => Promise<ImageData>;
}

/**
 * Sends pixel work to a worker created on first use, and runs it inline where workers are
 * unavailable. Requests run in order.
 */
export function createImageWorkerClient<Request>(
  createWorker: () => Worker,
  processInline: ProcessImage<Request>,
): ImageWorkerClient<Request> {
  let worker: Worker | undefined;
  let nextId = 1;
  const pending = new Map<
    number,
    { reject: (error: Error) => void; resolve: (image: ImageData) => void }
  >();

  function getWorker() {
    if (worker) return worker;
    worker = createWorker();
    worker.addEventListener(
      "message",
      function receiveReply(event: MessageEvent<ImageWorkerReply>) {
        const request = pending.get(event.data.id);
        if (!request) return;
        pending.delete(event.data.id);
        if ("error" in event.data) request.reject(new Error(event.data.error));
        else request.resolve(event.data.image);
      },
    );
    worker.addEventListener("error", function failPending() {
      for (const request of pending.values()) {
        request.reject(new Error("The image worker stopped."));
      }
      pending.clear();
      worker?.terminate();
      worker = undefined;
    });
    return worker;
  }

  return {
    process(image, request) {
      if (typeof Worker === "undefined") {
        const copy = new ImageData(Uint8ClampedArray.from(image.data), image.width, image.height);
        return Promise.resolve(processInline(copy, request));
      }
      const id = nextId;
      nextId += 1;
      return new Promise(function sendRequest(resolve, reject) {
        pending.set(id, { reject, resolve });
        const message: ImageWorkerRequest<Request> = { id, image, request };
        getWorker().postMessage(message);
      });
    },
  };
}
