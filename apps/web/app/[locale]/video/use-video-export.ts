"use client";

import { useEffect, useRef, useState } from "react";

import type { ExportReply, ExportRequest } from "./export-messages";

export type VideoExportState =
  | { readonly kind: "idle" }
  | { readonly kind: "exporting"; readonly progress: number }
  | { readonly file: File; readonly kind: "done"; readonly settingsKey: string }
  | { readonly kind: "error" };

export function useVideoExport() {
  const [state, setState] = useState<VideoExportState>({ kind: "idle" });
  const workerRef = useRef<Worker | null>(null);
  const settingsKeyRef = useRef("");

  useEffect(function stopExportWhenHidden() {
    return function terminateWorker() {
      workerRef.current?.terminate();
      workerRef.current = null;
      setState(function cancelRunningExport(current) {
        return current.kind === "exporting" ? { kind: "idle" } : current;
      });
    };
  }, []);

  function startExport(request: Omit<ExportRequest, "kind">, settingsKey: string) {
    settingsKeyRef.current = settingsKey;
    if (!workerRef.current) {
      const worker = new Worker(new URL("./export-worker.ts", import.meta.url), { type: "module" });
      worker.addEventListener(
        "message",
        function handleReply(event: { readonly data: ExportReply }) {
          const reply = event.data;
          if (reply.kind === "progress") setState({ kind: "exporting", progress: reply.progress });
          else if (reply.kind === "done") {
            setState({ file: reply.file, kind: "done", settingsKey: settingsKeyRef.current });
          } else if (reply.kind === "canceled") setState({ kind: "idle" });
          else setState({ kind: "error" });
        },
      );
      worker.addEventListener("error", function failCrashedExport() {
        worker.terminate();
        if (workerRef.current === worker) workerRef.current = null;
        setState({ kind: "error" });
      });
      workerRef.current = worker;
    }
    setState({ kind: "exporting", progress: 0 });
    workerRef.current.postMessage({ ...request, kind: "export" } satisfies ExportRequest, []);
  }

  function cancelExport() {
    workerRef.current?.postMessage({ kind: "cancel" });
  }

  return { cancelExport, startExport, state };
}
