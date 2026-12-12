"use client";

import { useEffect, useEffectEvent, useState } from "react";

export function useDebouncedValue<Value>(value: Value, delayMilliseconds = 250) {
  const [debouncedValue, setDebouncedValue] = useState(value);

  useEffect(
    function scheduleUpdate() {
      const timeoutId = window.setTimeout(function applyValue() {
        setDebouncedValue(value);
      }, delayMilliseconds);
      return function cancelUpdate() {
        window.clearTimeout(timeoutId);
      };
    },
    [value, delayMilliseconds],
  );

  return debouncedValue;
}

export function useDebouncedRequest<Request>(request: Request, delayMilliseconds: number) {
  const [settled, setSettled] = useState(request);
  const key = JSON.stringify(request);
  const commit = useEffectEvent(function commit(scheduledKey: string) {
    if (scheduledKey === key) setSettled(request);
  });
  useEffect(
    function schedule() {
      const timer = window.setTimeout(function settle() {
        commit(key);
      }, delayMilliseconds);
      return function cancel() {
        window.clearTimeout(timer);
      };
    },
    [key, delayMilliseconds],
  );
  return settled;
}
