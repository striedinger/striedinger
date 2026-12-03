import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { ExportRequest } from "./export-messages";

import { useVideoExport } from "./use-video-export";

const createdWorkers: CrashingWorker[] = [];

class CrashingWorker extends EventTarget {
  terminate = vi.fn<() => void>();
  postMessage = vi.fn<(message: unknown) => void>();

  constructor() {
    super();
    createdWorkers.push(this);
  }
}

afterEach(function restoreGlobals() {
  createdWorkers.length = 0;
  vi.unstubAllGlobals();
});

describe("useVideoExport", function () {
  it("reports an error and starts a fresh worker when the export worker crashes", function () {
    vi.stubGlobal("Worker", CrashingWorker);
    const { result } = renderHook(useVideoExport);
    const request = {} as Omit<ExportRequest, "kind">;

    act(function startFirstExport() {
      result.current.startExport(request, "first");
    });
    expect(result.current.state).toEqual({ kind: "exporting", progress: 0 });

    act(function crashWorker() {
      createdWorkers[0]?.dispatchEvent(new Event("error"));
    });
    expect(result.current.state).toEqual({ kind: "error" });
    expect(createdWorkers[0]?.terminate).toHaveBeenCalledOnce();

    act(function retryExport() {
      result.current.startExport(request, "second");
    });
    expect(createdWorkers).toHaveLength(2);
    expect(createdWorkers[1]?.postMessage).toHaveBeenCalledOnce();
  });
});
