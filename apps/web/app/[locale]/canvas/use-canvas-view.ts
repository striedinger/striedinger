import { useEffect, useState } from "react";

import {
  type CanvasView,
  type ViewAnchor,
  type ViewSize,
  clampView,
  createCoveringView,
  moveView,
} from "./canvas-view";

const pixelsPerWheelLine = 16;
const wheelZoomSpeed = 0.01;

interface MeasuredView {
  readonly size: ViewSize;
  readonly view: CanvasView;
}

export function useCanvasView<ContainerType extends HTMLElement>(
  container: Readonly<ContainerType> | null,
) {
  const [measured, setMeasured] = useState<MeasuredView | null>(null);

  useEffect(
    function followContainerSize(): (() => void) | undefined {
      if (!container) return undefined;
      const observer = new ResizeObserver(function measure() {
        const size = { height: container.clientHeight, width: container.clientWidth };
        if (size.width === 0 || size.height === 0) return;
        setMeasured(function resizeView(current) {
          return { size, view: current ? clampView(current.view, size) : createCoveringView(size) };
        });
      });
      observer.observe(container);
      return function stopFollowing() {
        observer.disconnect();
      };
    },
    [container],
  );

  useEffect(
    function moveWithWheel(): (() => void) | undefined {
      if (!container) return undefined;
      function handleWheel<EventType extends WheelEvent>(event: Readonly<EventType>) {
        event.preventDefault();
        const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE ? pixelsPerWheelLine : 1;
        const bounds =
          event.currentTarget instanceof Element
            ? event.currentTarget.getBoundingClientRect()
            : { left: 0, top: 0 };
        const from = { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
        const isZoom = event.ctrlKey || event.metaKey;
        const [deltaX, deltaY] =
          event.shiftKey && event.deltaX === 0
            ? [event.deltaY * unit, 0]
            : [event.deltaX * unit, event.deltaY * unit];
        setMeasured(function applyWheel(current) {
          if (!current) return current;
          const to = isZoom ? from : { x: from.x - deltaX, y: from.y - deltaY };
          const zoom = isZoom ? Math.exp(-deltaY * wheelZoomSpeed) : 1;
          return { ...current, view: moveView(current.view, from, to, zoom, current.size) };
        });
      }
      container.addEventListener("wheel", handleWheel, { passive: false });
      return function stopMovingWithWheel() {
        container.removeEventListener("wheel", handleWheel);
      };
    },
    [container],
  );

  function move(from: ViewAnchor, to: ViewAnchor, zoom: number) {
    setMeasured(function applyMove(current) {
      return current && { ...current, view: moveView(current.view, from, to, zoom, current.size) };
    });
  }

  return { measured, move };
}
