"use client";

import { useEffect, useState } from "react";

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
