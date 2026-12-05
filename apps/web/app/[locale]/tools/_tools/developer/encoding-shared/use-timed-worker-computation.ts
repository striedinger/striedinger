"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";

import type { EncodingWorkerReply, EncodingWorkerRequest } from "./worker-messages";

interface TimedWorkerComputationOptions<Request, Response> {
  /** Creates the tool's worker on first use, and again after a request timed out. */
  createWorker: () => Worker;
  /** Loads the same computation for environments without workers. */
  loadFallback: () => Promise<(request: Request) => Response>;
  /** `null` while there is nothing to compute. */
  request: Request | null;
  /** How long a request may run before the worker is stopped. */
  timeoutMilliseconds: number;
}

type ComputationState<Response> =
  | { key: string; status: "done"; response: Response }
  | { key: string; status: "failed" | "timed-out" };

interface TimedWorkerComputation<Response> {
  failed: boolean;
  isPending: boolean;
  /** The answer to the latest request, or the previous answer while a new one is pending. */
  response: Response | undefined;
  /** True when the worker was stopped because the request ran too long. */
  timedOut: boolean;
}

let nextRequestId = 0;

/**
 * Runs a computation in a worker whenever the request (compared as JSON) changes and stops the worker when it
 * runs too long, such as a regular expression that backtracks catastrophically. A request that
 * already settled is not run again, such as when a hidden page is shown again.
 */
export function useTimedWorkerComputation<Request, Response>({
  createWorker,
  loadFallback,
  request,
  timeoutMilliseconds,
}: TimedWorkerComputationOptions<Request, Response>): TimedWorkerComputation<Response> {
  const requestKey = request === null ? null : JSON.stringify(request);
  const [state, setState] = useState<ComputationState<Response> | null>(null);
  const workerRef = useRef<Worker | null>(null);

  const startWorker = useEffectEvent(function startWorker() {
    return createWorker();
  });
  const startFallback = useEffectEvent(function startFallback() {
    return loadFallback();
  });
  const isAlreadySettled = useEffectEvent(function isAlreadySettled(key: string) {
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
      if (requestKey === null || isAlreadySettled(requestKey)) return;
      const key = requestKey;
      const parsedRequest = JSON.parse(key) as Request;
      let isSettled = false;

      if (typeof Worker === "undefined") {
        void startFallback()
          .then(function computeWithoutWorker(compute) {
            const response = compute(parsedRequest);
            if (!isSettled) setState({ key, status: "done", response });
            return undefined;
          })
          .catch(function reportFailure() {
            if (!isSettled) setState({ key, status: "failed" });
          });
        return function ignoreFallback() {
          isSettled = true;
        };
      }

      const id = ++nextRequestId;
      const worker = workerRef.current ?? startWorker();
      workerRef.current = worker;

      function stopWorker() {
        worker.terminate();
        if (workerRef.current === worker) workerRef.current = null;
      }

      function handleReply(event: MessageEvent<EncodingWorkerReply<Response>>) {
        if (event.data.id !== id) return;
        isSettled = true;
        window.clearTimeout(timeoutId);
        setState(
          event.data.ok
            ? { key, status: "done", response: event.data.response }
            : { key, status: "failed" },
        );
      }

      function handleError() {
        isSettled = true;
        window.clearTimeout(timeoutId);
        stopWorker();
        setState({ key, status: "failed" });
      }

      const timeoutId = window.setTimeout(function stopSlowRequest() {
        if (isSettled) return;
        isSettled = true;
        stopWorker();
        setState({ key, status: "timed-out" });
      }, timeoutMilliseconds);

      worker.addEventListener("message", handleReply);
      worker.addEventListener("error", handleError);
      worker.postMessage({ id, request: parsedRequest } satisfies EncodingWorkerRequest<Request>);

      return function cancelRequest() {
        window.clearTimeout(timeoutId);
        worker.removeEventListener("message", handleReply);
        worker.removeEventListener("error", handleError);
        if (!isSettled) stopWorker();
      };
    },
    [requestKey, timeoutMilliseconds],
  );

  const currentState = state?.key === requestKey ? state : null;
  return {
    failed: currentState?.status === "failed",
    isPending: requestKey !== null && currentState === null,
    response: requestKey !== null && state?.status === "done" ? state.response : undefined,
    timedOut: currentState?.status === "timed-out",
  };
}
