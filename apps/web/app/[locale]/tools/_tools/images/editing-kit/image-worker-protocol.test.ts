import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { createImageWorkerClient } from "./image-worker-protocol";

interface SentRequest {
  id: number;
  request: string;
}

class FakeImageWorker extends EventTarget {
  sent: SentRequest[] = [];

  postMessage(message: SentRequest) {
    this.sent.push(message);
  }

  replyTo(request: string, image: ImageData) {
    const message = this.sent.find(function matches(sent) {
      return sent.request === request;
    });
    this.dispatchEvent(new MessageEvent("message", { data: { id: message?.id, image } }));
  }

  terminate() {
    this.sent = [];
  }
}

function createPixels(label: number) {
  return { data: new Uint8ClampedArray([label]), height: 1, width: 1 } as unknown as ImageData;
}

function processInline(image: ImageData) {
  return image;
}

describe("createImageWorkerClient", function () {
  let worker: FakeImageWorker;

  beforeEach(function () {
    vi.stubGlobal("Worker", FakeImageWorker);
    worker = new FakeImageWorker();
  });

  afterEach(function () {
    vi.unstubAllGlobals();
  });

  it("sends one request at a time and skips requests aborted while waiting", async function () {
    const client = createImageWorkerClient<string>(function createWorker() {
      return worker as unknown as Worker;
    }, processInline);
    const staleController = new AbortController();
    const first = client.process(createPixels(1), "first");
    const stale = client.process(createPixels(2), "stale", staleController.signal);
    const latest = client.process(createPixels(3), "latest");
    expect(
      worker.sent.map(function selectRequest(message) {
        return message.request;
      }),
    ).toEqual(["first"]);

    staleController.abort();
    worker.replyTo("first", createPixels(10));

    await expect(first).resolves.toEqual(createPixels(10));
    await expect(stale).rejects.toMatchObject({ name: "AbortError" });
    expect(
      worker.sent.map(function selectRequest(message) {
        return message.request;
      }),
    ).toEqual(["first", "latest"]);
    worker.replyTo("latest", createPixels(30));
    await expect(latest).resolves.toEqual(createPixels(30));
  });

  it("fails waiting requests when the worker stops", async function () {
    const client = createImageWorkerClient<string>(function createWorker() {
      return worker as unknown as Worker;
    }, processInline);
    const running = client.process(createPixels(1), "running");
    const waiting = client.process(createPixels(2), "waiting");
    worker.dispatchEvent(new Event("error"));
    await expect(running).rejects.toThrow("The image worker stopped.");
    await expect(waiting).rejects.toThrow("The image worker stopped.");
  });
});
