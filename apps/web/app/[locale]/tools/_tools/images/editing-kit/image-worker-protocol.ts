interface ImageWorkerRequest<Request> {
  readonly id: number;
  readonly image: ImageData;
  readonly request: Request;
}

type ImageWorkerReply =
  | { readonly id: number; readonly image: ImageData }
  | { readonly error: string; readonly id: number };

type ProcessImage<Request> = <ImageType extends ImageData>(
  image: Readonly<ImageType>,
  request: Request,
) => ImageData;

export function serveImageRequests<Request>(processImage: ProcessImage<Request>) {
  const scope = self;
  scope.addEventListener("message", function handleImageRequest<
    InputEventType extends { readonly data: ImageWorkerRequest<Request> },
  >(event: Readonly<InputEventType>) {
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
      scope.postMessage(reply, []);
    }
  });
}

interface ImageWorkerClient<Request> {
  readonly process: <ImageType extends ImageData>(
    image: Readonly<ImageType>,
    request: Request,
    signal?: Readonly<AbortSignal>,
  ) => Promise<ImageData>;
}

interface QueuedImageRequest<Request> {
  readonly image: ImageData;
  readonly reject: (error: unknown) => void;
  readonly request: Request;
  readonly resolve: <ImageType extends ImageData>(image: Readonly<ImageType>) => void;
  readonly signal: AbortSignal | undefined;
}

export function createImageWorkerClient<Request>(
  createWorker: () => Worker,
  processInline: ProcessImage<Request>,
): ImageWorkerClient<Request> {
  let worker: Worker | undefined;
  let nextId = 1;
  let active: (QueuedImageRequest<Request> & { readonly id: number }) | undefined;
  const queue: QueuedImageRequest<Request>[] = [];

  function failAll(error: Readonly<Error>) {
    const failed = active ? [active, ...queue] : [...queue];
    active = undefined;
    queue.length = 0;
    for (const request of failed) request.reject(error);
  }

  function getWorker() {
    if (worker) return worker;
    const started = createWorker();
    started.addEventListener("message", function receiveReply<
      EventType extends MessageEvent<ImageWorkerReply>,
    >(event: Readonly<EventType>) {
      if (!active || active.id !== event.data.id) return;
      const finished = active;
      active = undefined;
      if ("error" in event.data) finished.reject(new Error(event.data.error));
      else finished.resolve(event.data.image);
      sendNext();
    });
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
    while (next?.signal?.aborted === true) {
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
    getWorker().postMessage(message, []);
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

declare const self: Pick<Worker, "postMessage" | "addEventListener" | "removeEventListener">;
