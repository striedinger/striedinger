"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";

import type {
  WorkerReplyMessage,
  WorkerRequestMessage,
} from "../../../../../../lib/tools/worker-protocol";

interface WorkerComputationOptions<Request, Response> {
  createWorker: () => Worker;
  loadFallback: () => Promise<(request: Request) => Response>;
  request: Request | null;
  timeoutMilliseconds?: number;
}

type WorkerComputationState<Response> =
  | { key: string; status: "done"; response: Response }
  | { key: string; status: "failed" };

export interface WorkerComputation<Response> {
  failed: boolean;
  isPending: boolean;
  response: Response | undefined;
}

let nextRequestId = 0;

export function useWorkerComputation<Request, Response>({
  createWorker,
  loadFallback,
  request,
  timeoutMilliseconds,
}: WorkerComputationOptions<Request, Response>): WorkerComputation<Response> {
  const requestKey = request === null ? null : JSON.stringify(request);
  const [state, setState] = useState<WorkerComputationState<Response> | null>(null);
  const workerRef = useRef<Worker | null>(null);

  const currentRequest = useEffectEvent(function currentRequest() {
    return request;
  });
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
      if (requestKey === null || isAlreadyAnswered(requestKey)) return undefined;
      const key = requestKey;
      const parsedRequest = currentRequest();
      if (parsedRequest === null) return undefined;
      let isAnswered = false;

      if (typeof Worker === "undefined") {
        void startFallback()
          .then(function computeWithoutWorker(compute) {
            const response = compute(parsedRequest);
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
      worker.postMessage(
        { id, request: parsedRequest } satisfies WorkerRequestMessage<Request>,
        [],
      );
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
