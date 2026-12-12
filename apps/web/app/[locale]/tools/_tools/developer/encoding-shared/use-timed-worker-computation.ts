"use client";
import { useEffect, useEffectEvent, useRef, useState } from "react";

import type {
  WorkerReplyMessage,
  WorkerRequestMessage,
} from "../../../../../../lib/tools/worker-protocol";

import { consumeResult } from "../../../../../../lib/consume-result";

interface TimedWorkerComputationOptions<Request, Response> {
  readonly createWorker: () => Worker;
  readonly loadFallback: () => Promise<(request: Request) => Response>;
  readonly request: Request | null;
  readonly timeoutMilliseconds: number;
}

type ComputationState<Response> =
  | { readonly key: string; readonly status: "done"; readonly response: Response }
  | { readonly key: string; readonly status: "failed" | "timed-out" };

interface TimedWorkerComputation<Response> {
  readonly failed: boolean;
  readonly isPending: boolean;
  readonly response: Response | undefined;
  readonly timedOut: boolean;
}

let nextRequestId = 0;

export function useTimedWorkerComputation<Request, Response>({
  createWorker,
  loadFallback,
  request,
  timeoutMilliseconds,
}: TimedWorkerComputationOptions<Request, Response>): TimedWorkerComputation<Response> {
  const requestKey = request === null ? null : JSON.stringify(request);
  const [state, setState] = useState<ComputationState<Response> | null>(null);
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
    function computeRequest(): (() => void) | undefined {
      if (requestKey === null || isAlreadySettled(requestKey)) return undefined;
      const key = requestKey;
      const parsedRequest = currentRequest();
      if (parsedRequest === null) return undefined;

      let isSettled = false;

      if (typeof Worker === "undefined") {
        void consumeResult(startFallback(), function computeWithoutWorker(compute) {
          const response = compute(parsedRequest);
          if (!isSettled) setState({ key, status: "done", response });
        }).catch(function reportFailure() {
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

      function handleReply<EventType extends MessageEvent<WorkerReplyMessage<Response>>>(
        event: Readonly<EventType>,
      ) {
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
      worker.postMessage(
        { id, request: parsedRequest } satisfies WorkerRequestMessage<Request>,
        [],
      );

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
