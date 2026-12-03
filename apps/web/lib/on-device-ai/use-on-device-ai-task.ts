"use client";

import { useEffect, useRef, useState } from "react";

import type { IosIntelligenceStatus } from "../../components/ios/ios-intelligence-card";

import { isAbortError, monitorDownload } from "./on-device-ai-session";

interface OnDeviceAiTaskContext {
  /** Pass to `create()` so the card shows model download progress. */
  monitor: (monitor: AICreateMonitor) => void;
  signal: AbortSignal;
}

/**
 * Runs one on-device AI request at a time and tracks its status for `IosIntelligenceCard`.
 * Starting a new request, unmounting, or hiding the page cancels the previous one; a request
 * interrupted by hiding returns the card to idle so it can be started again.
 */
export function useOnDeviceAiTask() {
  const [status, setStatus] = useState<IosIntelligenceStatus>({ kind: "idle" });
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(function cancelWhenHidden() {
    return function abortRunningTask() {
      const controller = controllerRef.current;
      if (!controller || controller.signal.aborted) return;
      controller.abort();
      controllerRef.current = null;
      setStatus(function settleInterruptedTask(current) {
        return current.kind === "working" || current.kind === "downloading"
          ? { kind: "idle" }
          : current;
      });
    };
  }, []);

  async function run<Result>(
    task: (context: OnDeviceAiTaskContext) => Promise<Result>,
  ): Promise<Result | undefined> {
    controllerRef.current?.abort();
    const controller = new AbortController();
    controllerRef.current = controller;
    setStatus({ kind: "working" });
    try {
      const result = await task({
        monitor: monitorDownload(function showDownloadProgress(progress) {
          if (controller.signal.aborted) return;
          setStatus(
            progress > 0 && progress < 1 ? { kind: "downloading", progress } : { kind: "working" },
          );
        }),
        signal: controller.signal,
      });
      if (controller.signal.aborted) return undefined;
      setStatus({ kind: "done" });
      return result;
    } catch (error) {
      if (!controller.signal.aborted && !isAbortError(error)) setStatus({ kind: "error" });
      return undefined;
    }
  }

  function reset() {
    controllerRef.current?.abort();
    controllerRef.current = null;
    setStatus({ kind: "idle" });
  }

  return { reset, run, status };
}
