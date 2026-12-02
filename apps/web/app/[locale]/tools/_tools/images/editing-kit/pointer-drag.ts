import type { Point } from "./geometry";

interface PointerDragHandlers {
  onEnd?: () => void;
  /** Receives the pointer's total movement in CSS pixels and its current client position. */
  onMove: (delta: Point, client: Point) => void;
}

/**
 * Follows a pointer from a `pointerdown` until it is released, capturing it so the drag keeps
 * going outside the element.
 */
export function startPointerDrag(
  event: { clientX: number; clientY: number; currentTarget: Element; pointerId: number },
  { onEnd, onMove }: PointerDragHandlers,
) {
  const element = event.currentTarget;
  const start = { x: event.clientX, y: event.clientY };
  const { pointerId } = event;
  element.setPointerCapture(pointerId);

  function handleMove(moveEvent: Event) {
    if (!(moveEvent instanceof PointerEvent) || moveEvent.pointerId !== pointerId) return;
    onMove(
      { x: moveEvent.clientX - start.x, y: moveEvent.clientY - start.y },
      { x: moveEvent.clientX, y: moveEvent.clientY },
    );
  }

  function handleEnd(endEvent: Event) {
    if (!(endEvent instanceof PointerEvent) || endEvent.pointerId !== pointerId) return;
    element.removeEventListener("pointermove", handleMove);
    element.removeEventListener("pointerup", handleEnd);
    element.removeEventListener("pointercancel", handleEnd);
    onEnd?.();
  }

  element.addEventListener("pointermove", handleMove);
  element.addEventListener("pointerup", handleEnd);
  element.addEventListener("pointercancel", handleEnd);
}

/** Arrow-key movement in pixels, ten times larger with Shift, or `null` for other keys. */
export function getArrowKeyDelta(event: { key: string; shiftKey: boolean }, step: number) {
  const distance = event.shiftKey ? step * 10 : step;
  switch (event.key) {
    case "ArrowLeft":
      return { x: -distance, y: 0 };
    case "ArrowRight":
      return { x: distance, y: 0 };
    case "ArrowUp":
      return { x: 0, y: -distance };
    case "ArrowDown":
      return { x: 0, y: distance };
    default:
      return null;
  }
}
