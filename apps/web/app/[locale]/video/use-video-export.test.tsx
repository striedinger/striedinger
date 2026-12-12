import type * as React from "react";

import { act, renderHook } from "@testing-library/react";
import { Activity, type ReactNode } from "react";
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

let activityMode: "hidden" | "visible" = "visible";

function PageActivity<Props extends { readonly children: ReactNode }>({
  children,
}: Readonly<Props>): React.JSX.Element {
  return <Activity mode={activityMode}>{children}</Activity>;
}

afterEach(function restoreGlobals() {
  createdWorkers.length = 0;
  vi.unstubAllGlobals();
});

describe("useVideoExport", function () {
  it("reports an error and starts a fresh worker when the export worker crashes", function () {
    vi.stubGlobal("Worker", CrashingWorker);
    const { result } = renderHook(useVideoExport);
    const request = exportRequest();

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

  it("is not stuck exporting when the page is hidden mid-export and shown again", function () {
    vi.stubGlobal("Worker", CrashingWorker);
    activityMode = "visible";
    const { rerender, result } = renderHook(useVideoExport, { wrapper: PageActivity });

    act(function startExport() {
      result.current.startExport(exportRequest(), "settings");
    });
    activityMode = "hidden";
    rerender();
    activityMode = "visible";
    rerender();

    expect(result.current.state).toEqual({ kind: "idle" });
    expect(createdWorkers[0]?.terminate).toHaveBeenCalledOnce();

    act(function exportAgain() {
      result.current.startExport(exportRequest(), "settings");
    });
    expect(createdWorkers).toHaveLength(2);
  });
});

function exportRequest(): Omit<ExportRequest, "kind"> {
  return {
    captionLanguage: null,
    captionMode: "track",
    captions: [],
    cover: null,
    details: { description: "", removeLocation: true, title: "Example" },
    exactCuts: false,
    file: new File(["sample"], "clip.mp4", { type: "video/mp4" }),
    outputName: "output.mp4",
    resize: null,
    trim: { start: 0, end: 1 },
    watermark: null,
  };
}
