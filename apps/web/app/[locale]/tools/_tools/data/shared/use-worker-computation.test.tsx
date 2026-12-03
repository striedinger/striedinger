import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { useWorkerComputation } from "./use-worker-computation";

class SilentWorker extends EventTarget {
  terminate = vi.fn<() => void>();
  postMessage() {}
}

const silentWorker = new SilentWorker();

function createSilentWorker() {
  return silentWorker as unknown as Worker;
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
});
