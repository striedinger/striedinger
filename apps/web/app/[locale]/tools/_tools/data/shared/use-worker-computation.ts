"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";

import type { WorkerReplyMessage, WorkerRequestMessage } from "./worker-protocol";

interface WorkerComputationOptions<Request, Response> {
  /** Creates the tool's worker on first use. */
  createWorker: () => Worker;
  /** Loads the same computation for browsers and tests without workers. */
  loadFallback: () => Promise<(request: Request) => Response>;
  /** `null` while there is nothing to compute. */
  request: Request | null;
  /**
   * Stops the worker and reports a failure when an answer takes longer than this, for
   * computations that run patterns from the person, which can backtrack for hours.
   */
  timeoutMilliseconds?: number;
}

type WorkerComputationState<Response> =
  | { key: string; status: "done"; response: Response }
  | { key: string; status: "failed" };

export interface WorkerComputation<Response> {
  /** True when the request failed, such as when the worker ran out of memory. */
  failed: boolean;
  /** True while the latest request has not been answered yet. */
  isPending: boolean;
  /** The answer to the latest request, or the previous answer while a new one is pending. */
  response: Response | undefined;
}

let nextRequestId = 0;

/**
 * Runs a computation in a worker whenever the request changes, cancelling a computation that
 * is still running when a newer request arrives, so the main thread stays responsive. A request
 * that already has an answer is not computed again, such as when a hidden page is shown again;
 * the worker is recreated on the next new request.
 */
export function useWorkerComputation<Request, Response>({
  createWorker,
  loadFallback,
  request,
  timeoutMilliseconds,
}: WorkerComputationOptions<Request, Response>): WorkerComputation<Response> {
  const requestKey = request === null ? null : JSON.stringify(request);
  const [state, setState] = useState<WorkerComputationState<Response> | null>(null);
  const workerRef = useRef<Worker | null>(null);

  const startWorker = useEffectEvent(function startWorker() {
    return createWorker();
  });
  const startFallback = useEffectEvent(function startFallback() {
    return loadFallback();
  });
  const isAlreadyAnswered = useEffectEvent(function isAlreadyAnswered(key: string) {
    return state?.key === key;
  });

  useEffect(function terminateWorkerOnUnmount() {
    return function terminateWorker() {
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, []);

  useEffect(
    function computeRequest() {
      if (requestKey === null || isAlreadyAnswered(requestKey)) return;
      const key = requestKey;
      let isAnswered = false;

      if (typeof Worker === "undefined") {
        void startFallback()
          .then(function computeWithoutWorker(compute) {
            const response = compute(JSON.parse(key) as Request);
            if (!isAnswered) setState({ key, status: "done", response });
            return undefined;
          })
          .catch(function reportFailure() {
            if (!isAnswered) setState({ key, status: "failed" });
          });
        return function ignoreFallback() {
          isAnswered = true;
        };
      }

      const id = ++nextRequestId;
      const worker = workerRef.current ?? startWorker();
      workerRef.current = worker;
      let timeout: number | undefined;

      function handleReply(event: MessageEvent<WorkerReplyMessage<Response>>) {
        if (event.data.id !== id) return;
        isAnswered = true;
        window.clearTimeout(timeout);
        setState(
          event.data.ok
            ? { key, status: "done", response: event.data.response }
            : { key, status: "failed" },
        );
      }

      function handleError() {
        isAnswered = true;
        window.clearTimeout(timeout);
        worker.terminate();
        if (workerRef.current === worker) workerRef.current = null;
        setState({ key, status: "failed" });
      }

      worker.addEventListener("message", handleReply);
      worker.addEventListener("error", handleError);
      worker.postMessage({ id, request: key } satisfies WorkerRequestMessage);
      if (timeoutMilliseconds !== undefined) {
        timeout = window.setTimeout(handleError, timeoutMilliseconds);
      }

      return function cancelRequest() {
        window.clearTimeout(timeout);
        worker.removeEventListener("message", handleReply);
        worker.removeEventListener("error", handleError);
        if (!isAnswered) {
          worker.terminate();
          if (workerRef.current === worker) workerRef.current = null;
        }
      };
    },
    [requestKey, timeoutMilliseconds],
  );

  const current = state?.key === requestKey ? state : null;
  return {
    failed: current?.status === "failed",
    isPending: requestKey !== null && current === null,
    response: requestKey !== null && state?.status === "done" ? state.response : undefined,
  };
}
