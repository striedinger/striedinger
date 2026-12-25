import type { PointerEvent as ReactPointerEvent } from "react";

import { useRef } from "react";

import type { CanvasView, ViewAnchor } from "./canvas-view";
import type { BoardPosition } from "./live-update";

type SurfaceEvent = ReactPointerEvent<HTMLElement>;

interface CanvasPointersOptions {
  readonly onCancelStroke: () => void;
  readonly onEndStroke: () => void;
  readonly onMove: (position: BoardPosition | null) => void;
  readonly onMoveView: (from: ViewAnchor, to: ViewAnchor, zoom: number) => void;
  readonly onStartStroke: (position: BoardPosition) => void;
  readonly view: CanvasView | undefined;
}

interface ActiveDrawing {
  readonly isPen: boolean;
  readonly pointerId: number;
  readonly target: EventTarget;
}

interface PointerState {
  drawing: ActiveDrawing | null;
  isCancellingStroke: boolean;
  isMovingView: boolean;
  readonly pointers: Map<number, ViewAnchor>;
  sawPen: boolean;
}

function readAnchor<EventType extends SurfaceEvent>(event: Readonly<EventType>): ViewAnchor {
  const bounds = event.currentTarget.getBoundingClientRect();
  return { x: event.clientX - bounds.left, y: event.clientY - bounds.top };
}

function measurePointers(pointers: ReadonlyMap<number, ViewAnchor>) {
  const anchors = Array.from(pointers.values());
  const total = anchors.reduce(
    function addAnchor(sum, anchor) {
      return { x: sum.x + anchor.x, y: sum.y + anchor.y };
    },
    { x: 0, y: 0 },
  );
  const [first, second] = anchors;
  return {
    center: { x: total.x / anchors.length, y: total.y / anchors.length },
    spread: first && second ? Math.hypot(first.x - second.x, first.y - second.y) : 0,
  };
}

export function useCanvasPointers({
  onCancelStroke,
  onEndStroke,
  onMove,
  onMoveView,
  onStartStroke,
  view,
}: CanvasPointersOptions) {
  const state = useRef<PointerState>({
    drawing: null,
    isCancellingStroke: false,
    isMovingView: false,
    pointers: new Map(),
    sawPen: false,
  });

  function toBoard(anchor: ViewAnchor): BoardPosition | null {
    return view === undefined
      ? null
      : { x: (anchor.x - view.x) / view.scale, y: (anchor.y - view.y) / view.scale };
  }

  function startMovingView<EventType extends SurfaceEvent>(event: Readonly<EventType>) {
    const { current } = state;
    event.stopPropagation();
    if (current.isMovingView) return;
    current.isMovingView = true;
    if (current.drawing === null) return;
    const { pointerId, target } = current.drawing;
    current.drawing = null;
    onCancelStroke();
    current.isCancellingStroke = true;
    target.dispatchEvent(new PointerEvent("pointercancel", { bubbles: true, pointerId }));
    current.isCancellingStroke = false;
  }

  function handlePointerDown<EventType extends SurfaceEvent>(event: Readonly<EventType>) {
    const { current } = state;
    if (event.pointerType === "pen") {
      current.sawPen = true;
      current.isMovingView = false;
      current.pointers.clear();
    }
    const anchor = readAnchor(event);
    if (event.pointerType === "mouse" && event.button !== 0) {
      if (event.button !== 1) {
        event.stopPropagation();
        return;
      }
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      current.pointers.set(event.pointerId, anchor);
      startMovingView(event);
      return;
    }
    if (event.pointerType === "touch") {
      if (current.drawing?.isPen === true) {
        event.stopPropagation();
        return;
      }
      current.pointers.set(event.pointerId, anchor);
      if (current.pointers.size > 1 || current.isMovingView) {
        startMovingView(event);
        return;
      }
      if (current.sawPen) {
        event.stopPropagation();
        return;
      }
    }
    if (current.drawing !== null || event.target === event.currentTarget) return;
    current.drawing = {
      isPen: event.pointerType === "pen",
      pointerId: event.pointerId,
      target: event.target,
    };
    const position = toBoard(anchor);
    if (position) onStartStroke(position);
  }

  function handlePointerMove<EventType extends SurfaceEvent>(event: Readonly<EventType>) {
    const { current } = state;
    if (event.pointerType === "pen") current.sawPen = true;
    const anchor = readAnchor(event);
    if (current.isMovingView) {
      event.stopPropagation();
      if (!current.pointers.has(event.pointerId)) return;
      const before = measurePointers(current.pointers);
      current.pointers.set(event.pointerId, anchor);
      const after = measurePointers(current.pointers);
      const zoom = before.spread > 0 && after.spread > 0 ? after.spread / before.spread : 1;
      onMoveView(before.center, after.center, zoom);
      return;
    }
    if (event.pointerType === "touch" && current.sawPen) return;
    if (current.pointers.has(event.pointerId)) current.pointers.set(event.pointerId, anchor);
    onMove(toBoard(anchor));
  }

  function handlePointerEnd<EventType extends SurfaceEvent>(event: Readonly<EventType>) {
    const { current } = state;
    if (current.isCancellingStroke) return;
    current.pointers.delete(event.pointerId);
    if (current.drawing?.pointerId === event.pointerId) {
      current.drawing = null;
      onEndStroke();
    }
    if (!current.isMovingView) return;
    event.stopPropagation();
    if (current.pointers.size === 0) current.isMovingView = false;
  }

  function handlePointerLeave<EventType extends SurfaceEvent>(event: Readonly<EventType>) {
    if (event.pointerType !== "touch") onMove(null);
  }

  return {
    onPointerCancelCapture: handlePointerEnd,
    onPointerDownCapture: handlePointerDown,
    onPointerLeave: handlePointerLeave,
    onPointerMoveCapture: handlePointerMove,
    onPointerUpCapture: handlePointerEnd,
  };
}
