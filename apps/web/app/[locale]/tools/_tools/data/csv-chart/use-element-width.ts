"use client";

import { useEffect, useRef, useState } from "react";

export function useElementWidth<Element extends HTMLElement>(initialWidth: number) {
  const elementRef = useRef<Element>(null);
  const [width, setWidth] = useState(initialWidth);

  useEffect(function observeWidth(): (() => void) | undefined {
    const element = elementRef.current;
    if (!element) return undefined;
    const observer = new ResizeObserver(function updateWidth<Item extends ResizeObserverEntry>(
      entries: readonly Readonly<Item>[],
    ) {
      const [entry] = entries;
      if (entry) setWidth(Math.max(240, Math.round(entry.contentRect.width)));
    });
    observer.observe(element);
    return function stopObserving() {
      observer.disconnect();
    };
  }, []);

  return { elementRef, width };
}
