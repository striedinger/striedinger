"use client";

import { useEffect } from "react";

export function useKeyboardInset<TargetType extends HTMLElement>(
  target: Readonly<TargetType> | null,
) {
  useEffect(
    function trackVisualViewport(): (() => void) | undefined {
      const viewport = window.visualViewport;
      if (!target || !viewport) return undefined;
      const element: HTMLElement = target;
      const visualViewport: VisualViewport = viewport;
      let frame = 0;

      function updateInset() {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(function writeInset() {
          const visibleBottom = visualViewport.offsetTop + visualViewport.height;
          const inset = Math.max(0, element.getBoundingClientRect().bottom - visibleBottom);
          element.style.setProperty("--keyboard-inset", `${Math.round(inset)}px`);
        });
      }

      visualViewport.addEventListener("resize", updateInset);
      visualViewport.addEventListener("scroll", updateInset);
      updateInset();
      return function stopTrackingVisualViewport() {
        cancelAnimationFrame(frame);
        visualViewport.removeEventListener("resize", updateInset);
        visualViewport.removeEventListener("scroll", updateInset);
        element.style.removeProperty("--keyboard-inset");
      };
    },
    [target],
  );
}
