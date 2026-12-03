import { act, renderHook } from "@testing-library/react";
import { Activity, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { WorkerRequestMessage } from "./worker-protocol";

import { useWorkerComputation } from "./use-worker-computation";

class SilentWorker extends EventTarget {
  terminate = vi.fn<() => void>();
  postMessage() {}
}

const silentWorker = new SilentWorker();

function createSilentWorker() {
  return silentWorker as unknown as Worker;
}

class AnsweringWorker extends EventTarget {
  static created: AnsweringWorker[] = [];
  received: WorkerRequestMessage[] = [];
  terminate = vi.fn<() => void>();

  constructor() {
    super();
    AnsweringWorker.created.push(this);
  }

  postMessage(message: WorkerRequestMessage) {
    this.received.push(message);
  }

  answerLatest() {
    const latest = this.received.at(-1);
    if (!latest) throw new Error("The worker received no request.");
    const response = (JSON.parse(latest.request) as string).toUpperCase();
    this.dispatchEvent(
      new MessageEvent("message", { data: { id: latest.id, ok: true, response } }),
    );
  }
}

function createAnsweringWorker() {
  return new AnsweringWorker() as unknown as Worker;
}

let activityMode: "hidden" | "visible" = "visible";

function PageActivity({ children }: { children: ReactNode }) {
  return <Activity mode={activityMode}>{children}</Activity>;
}

function useUppercaseComputation(request: string) {
  return useWorkerComputation<string, string>({
    createWorker: createAnsweringWorker,
    loadFallback,
    request,
  });
}

function hideAndShowPage(rerender: (request: string) => void, request: string) {
  activityMode = "hidden";
  rerender(request);
  activityMode = "visible";
  rerender(request);
}

function echo(request: string) {
  return request;
}

function loadFallback() {
  return Promise.resolve(echo);
}

function useBacktrackingComputation() {
  return useWorkerComputation<string, string>({
    createWorker: createSilentWorker,
    loadFallback,
    request: "(a+)+$",
    timeoutMilliseconds: 1000,
  });
}

afterEach(function restoreGlobals() {
  activityMode = "visible";
  AnsweringWorker.created = [];
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("useWorkerComputation", function () {
  it("stops a worker that does not answer in time and reports the failure", function () {
    vi.useFakeTimers();
    vi.stubGlobal("Worker", SilentWorker);
    const { result } = renderHook(useBacktrackingComputation);
    expect(result.current.isPending).toBe(true);

    act(function waitPastTimeout() {
      vi.advanceTimersByTime(1000);
    });

    expect(silentWorker.terminate).toHaveBeenCalledOnce();
    expect(result.current).toMatchObject({ failed: true, isPending: false });
  });

  it("keeps an answer without computing it again when the page is shown again", function () {
    vi.stubGlobal("Worker", AnsweringWorker);
    const { rerender, result } = renderHook(useUppercaseComputation, {
      initialProps: "json",
      wrapper: PageActivity,
    });
    act(function answer() {
      AnsweringWorker.created[0]?.answerLatest();
    });
    const answered = result.current;
    expect(answered).toMatchObject({ isPending: false, response: "JSON" });

    hideAndShowPage(rerender, "json");

    expect(result.current.isPending).toBe(false);
    expect(result.current.response).toBe(answered.response);
    expect(AnsweringWorker.created).toHaveLength(1);
    expect(AnsweringWorker.created[0]?.received).toHaveLength(1);
  });

  it("runs an unanswered request again when the page is shown again", function () {
    vi.stubGlobal("Worker", AnsweringWorker);
    const { rerender, result } = renderHook(useUppercaseComputation, {
      initialProps: "json",
      wrapper: PageActivity,
    });

    hideAndShowPage(rerender, "json");
    expect(AnsweringWorker.created[0]?.terminate).toHaveBeenCalled();
    expect(result.current.isPending).toBe(true);

    act(function answer() {
      AnsweringWorker.created.at(-1)?.answerLatest();
    });

    expect(AnsweringWorker.created).toHaveLength(2);
    expect(result.current).toMatchObject({ isPending: false, response: "JSON" });
  });
});
