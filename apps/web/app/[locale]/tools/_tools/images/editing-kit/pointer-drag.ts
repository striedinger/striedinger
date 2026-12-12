import type { Point } from "./geometry";

interface PointerDragHandlers {
  readonly onEnd?: () => void;
  readonly onMove: (delta: Point, client: Point) => void;
}

export function startPointerDrag<
  EventType extends {
    readonly clientX: number;
    readonly clientY: number;
    readonly currentTarget: Element;
    readonly pointerId: number;
  },
>(event: Readonly<EventType>, { onEnd, onMove }: PointerDragHandlers) {
  const element = event.currentTarget;
  const start = { x: event.clientX, y: event.clientY };
  const { pointerId } = event;
  element.setPointerCapture(pointerId);

  function handleMove(moveEvent: Readonly<Event>) {
    if (!(moveEvent instanceof PointerEvent) || moveEvent.pointerId !== pointerId) return;
    onMove(
      { x: moveEvent.clientX - start.x, y: moveEvent.clientY - start.y },
      { x: moveEvent.clientX, y: moveEvent.clientY },
    );
  }

  function handleEnd(endEvent: Readonly<Event>) {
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

export function getArrowKeyDelta(
  event: { readonly key: string; readonly shiftKey: boolean },
  step: number,
) {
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
