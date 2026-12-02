"use client";

import { useEffect, useRef, useState } from "react";

/** Tracks an element's content width, so a chart can redraw to fit its container. */
export function useElementWidth<Element extends HTMLElement>(initialWidth: number) {
  const elementRef = useRef<Element>(null);
  const [width, setWidth] = useState(initialWidth);

  useEffect(function observeWidth() {
    const element = elementRef.current;
    if (!element) return;
    const observer = new ResizeObserver(function updateWidth(entries) {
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
