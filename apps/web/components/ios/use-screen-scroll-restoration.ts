"use client";

import { useLayoutEffect, useRef } from "react";

export function useScreenScrollRestoration<Element extends HTMLElement = HTMLDivElement>() {
  const scrollerRef = useRef<Element>(null);
  const savedPositionRef = useRef(0);

  useLayoutEffect(function restoreScrollPosition(): (() => void) | undefined {
    const scroller = scrollerRef.current;
    if (!scroller) return undefined;
    if (savedPositionRef.current > 0) scroller.scrollTop = savedPositionRef.current;
    return function saveScrollPosition() {
      savedPositionRef.current = scroller.scrollTop;
    };
  }, []);

  return scrollerRef;
}
