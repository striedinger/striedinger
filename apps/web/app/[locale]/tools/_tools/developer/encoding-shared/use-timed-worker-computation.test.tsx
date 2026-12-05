import { act, renderHook } from "@testing-library/react";
import { Activity, type ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { EncodingWorkerRequest } from "./worker-messages";

import { useTimedWorkerComputation } from "./use-timed-worker-computation";

class AnsweringWorker extends EventTarget {
  static created: AnsweringWorker[] = [];
  received: EncodingWorkerRequest<string>[] = [];
  terminate = vi.fn<() => void>();

  constructor() {
    super();
    AnsweringWorker.created.push(this);
  }

  postMessage(message: EncodingWorkerRequest<string>) {
    this.received.push(message);
  }

  answerLatest() {
    const latest = this.received.at(-1);
    if (!latest) throw new Error("The worker received no request.");
    this.dispatchEvent(
      new MessageEvent("message", {
        data: { id: latest.id, ok: true, response: latest.request.toUpperCase() },
      }),
    );
  }
}

function createAnsweringWorker() {
  return new AnsweringWorker() as unknown as Worker;
}

function loadFallback() {
  return Promise.resolve(function uppercase(request: string) {
    return request.toUpperCase();
  });
}

let activityMode: "hidden" | "visible" = "visible";

function PageActivity({ children }: { children: ReactNode }) {
  return <Activity mode={activityMode}>{children}</Activity>;
}

function useUppercaseComputation(request: string) {
  return useTimedWorkerComputation<string, string>({
    createWorker: createAnsweringWorker,
    loadFallback,
    request,
    timeoutMilliseconds: 1000,
  });
}

function hideAndShowPage(rerender: (request: string) => void, request: string) {
  activityMode = "hidden";
  rerender(request);
  activityMode = "visible";
  rerender(request);
}

afterEach(function restoreGlobals() {
  activityMode = "visible";
  AnsweringWorker.created = [];
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("useTimedWorkerComputation", function () {
  it("keeps an answer without computing it again when the page is shown again", function () {
    vi.stubGlobal("Worker", AnsweringWorker);
    const { rerender, result } = renderHook(useUppercaseComputation, {
      initialProps: "diff",
      wrapper: PageActivity,
    });
    act(function answer() {
      AnsweringWorker.created[0]?.answerLatest();
    });
    expect(result.current).toMatchObject({ isPending: false, response: "DIFF" });

    hideAndShowPage(rerender, "diff");

    expect(result.current).toMatchObject({ isPending: false, response: "DIFF" });
    expect(AnsweringWorker.created).toHaveLength(1);
    expect(AnsweringWorker.created[0]?.received).toHaveLength(1);
  });

  it("does not rerun a request that timed out when the page is shown again", function () {
    vi.useFakeTimers();
    vi.stubGlobal("Worker", AnsweringWorker);
    const { rerender, result } = renderHook(useUppercaseComputation, {
      initialProps: "(a+)+$",
      wrapper: PageActivity,
    });
    act(function waitPastTimeout() {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current.timedOut).toBe(true);

    hideAndShowPage(rerender, "(a+)+$");

    expect(result.current.timedOut).toBe(true);
    expect(AnsweringWorker.created).toHaveLength(1);
  });

  it("runs an unanswered request again when the page is shown again", function () {
    vi.stubGlobal("Worker", AnsweringWorker);
    const { rerender, result } = renderHook(useUppercaseComputation, {
      initialProps: "diff",
      wrapper: PageActivity,
    });

    hideAndShowPage(rerender, "diff");
    expect(result.current.isPending).toBe(true);

    act(function answer() {
      AnsweringWorker.created.at(-1)?.answerLatest();
    });

    expect(AnsweringWorker.created).toHaveLength(2);
    expect(result.current).toMatchObject({ isPending: false, response: "DIFF" });
  });
});
