"use client";

import { useEffect, useRef, useState } from "react";

import type { WorkerRunner } from "./worker-runner";

/**
 * Starts a worker runner on first use and stops its worker when the component unmounts. The
 * returned function keeps its identity, so effects can depend on it.
 */
export function useWorkerRunner<Request, Response>(
  createRunner: () => WorkerRunner<Request, Response>,
) {
  const runnerRef = useRef<WorkerRunner<Request, Response> | null>(null);
  const [runInWorker] = useState(function createRunFunction() {
    return function runRequest(request: Request) {
      runnerRef.current ??= createRunner();
      return runnerRef.current.run(request);
    };
  });

  useEffect(function disposeOnUnmount() {
    return function disposeRunner() {
      runnerRef.current?.dispose();
      runnerRef.current = null;
    };
  }, []);

  return runInWorker;
}
