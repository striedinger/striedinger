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
  /**
   * Processes a copy of the image, so the caller's pixels stay usable. A request whose `signal`
   * aborts before the worker reaches it is skipped and rejects with an `AbortError`, so a preview
   * that changes quickly never waits behind work nobody will see.
   */
  process: (image: ImageData, request: Request, signal?: AbortSignal) => Promise<ImageData>;
}

interface QueuedImageRequest<Request> {
  image: ImageData;
  reject: (error: unknown) => void;
  request: Request;
  resolve: (image: ImageData) => void;
  signal: AbortSignal | undefined;
}

/**
 * Sends pixel work to a worker created on first use, and runs it inline where workers are
 * unavailable. Requests run one at a time, in order.
 */
export function createImageWorkerClient<Request>(
  createWorker: () => Worker,
  processInline: ProcessImage<Request>,
): ImageWorkerClient<Request> {
  let worker: Worker | undefined;
  let nextId = 1;
  let active: (QueuedImageRequest<Request> & { id: number }) | undefined;
  const queue: QueuedImageRequest<Request>[] = [];

  function failAll(error: Error) {
    const failed = active ? [active, ...queue] : [...queue];
    active = undefined;
    queue.length = 0;
    for (const request of failed) request.reject(error);
  }

  function getWorker() {
    if (worker) return worker;
    const started = createWorker();
    started.addEventListener(
      "message",
      function receiveReply(event: MessageEvent<ImageWorkerReply>) {
        if (!active || active.id !== event.data.id) return;
        const finished = active;
        active = undefined;
        if ("error" in event.data) finished.reject(new Error(event.data.error));
        else finished.resolve(event.data.image);
        sendNext();
      },
    );
    started.addEventListener("error", function failPending() {
      started.terminate();
      if (worker === started) worker = undefined;
      failAll(new Error("The image worker stopped."));
    });
    worker = started;
    return started;
  }

  function sendNext() {
    if (active) return;
    let next = queue.shift();
    while (next?.signal?.aborted) {
      next.reject(new DOMException("The image request was cancelled.", "AbortError"));
      next = queue.shift();
    }
    if (!next) return;
    active = { ...next, id: nextId };
    nextId += 1;
    const message: ImageWorkerRequest<Request> = {
      id: active.id,
      image: next.image,
      request: next.request,
    };
    getWorker().postMessage(message);
  }

  return {
    process(image, request, signal) {
      if (typeof Worker === "undefined") {
        const copy = new ImageData(Uint8ClampedArray.from(image.data), image.width, image.height);
        return Promise.resolve(processInline(copy, request));
      }
      return new Promise(function queueRequest(resolve, reject) {
        queue.push({ image, reject, request, resolve, signal });
        sendNext();
      });
    },
  };
}
