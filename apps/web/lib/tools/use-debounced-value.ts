"use client";

import { useEffect, useState } from "react";

/** Follows a value after it has stopped changing, so expensive derived output waits for typing to pause. */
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
