"use client";

import type { PointerEvent as ReactPointerEvent } from "react";

import { useEffect, useEffectEvent, useRef } from "react";

import { clampPan, zoomAround, type PanZoomState } from "./pan-zoom-math";

interface Size {
  readonly height: number;
  readonly width: number;
}

interface UsePanZoomOptions {
  readonly canSwipe?: boolean;
  readonly content: Size;
  readonly limits: { readonly max: number; readonly min: number };
  readonly onChange: (state: PanZoomState) => void;
  readonly onSwipe?: (direction: -1 | 1) => void;
  readonly state: PanZoomState;
}

interface PointerPosition {
  readonly x: number;
  readonly y: number;
}

interface Gesture {
  distance: number;
  midpoint: PointerPosition;
  readonly startedAt: number;
  readonly startPoint: PointerPosition;
}

function getMidpoint(points: readonly PointerPosition[]) {
  const [first, second] = points;
  if (!first || !second) return first ?? { x: 0, y: 0 };
  return { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 };
}

function getDistance(points: readonly PointerPosition[]) {
  const [first, second] = points;
  return first && second ? Math.hypot(first.x - second.x, first.y - second.y) : 0;
}

export function usePanZoom({
  canSwipe = false,
  content,
  limits,
  onChange,
  onSwipe,
  state,
}: UsePanZoomOptions) {
  const viewportRef = useRef<HTMLFieldSetElement>(null);
  const pointersRef = useRef(new Map<number, PointerPosition>());
  const gestureRef = useRef<Gesture | null>(null);
  const stateRef = useRef(state);

  useEffect(
    function trackState() {
      stateRef.current = state;
    },
    [state],
  );

  function getViewportSize(): Size {
    const rect = viewportRef.current?.getBoundingClientRect();
    return { width: rect?.width ?? 0, height: rect?.height ?? 0 };
  }

  function toLocalPoint(clientX: number, clientY: number): PointerPosition {
    const rect = viewportRef.current?.getBoundingClientRect();
    return { x: clientX - (rect?.left ?? 0), y: clientY - (rect?.top ?? 0) };
  }

  function commit(next: PanZoomState) {
    const clamped = clampPan(next, content, getViewportSize());
    stateRef.current = clamped;
    onChange(clamped);
  }

  function zoomBy(factor: number, point?: PointerPosition) {
    const size = getViewportSize();
    commit(
      zoomAround(
        stateRef.current,
        factor,
        point ?? { x: size.width / 2, y: size.height / 2 },
        limits,
      ),
    );
  }

  const handleWheel = useEffectEvent(function handleWheel<EventType extends WheelEvent>(
    event: Readonly<EventType>,
  ) {
    event.preventDefault();
    const speed = event.ctrlKey ? 0.01 : 0.0015;
    zoomBy(Math.exp(-event.deltaY * speed), toLocalPoint(event.clientX, event.clientY));
  });

  useEffect(function listenToWheel(): (() => void) | undefined {
    const viewport = viewportRef.current;
    if (!viewport) return undefined;
    viewport.addEventListener("wheel", handleWheel, { passive: false });
    return function stopListening() {
      viewport.removeEventListener("wheel", handleWheel);
    };
  }, []);

  function startGesture() {
    const points = [...pointersRef.current.values()];
    const midpoint = getMidpoint(points);
    gestureRef.current = {
      distance: getDistance(points),
      midpoint,
      startedAt: performance.now(),
      startPoint: midpoint,
    };
  }

  function handlePointerDown<EventType extends ReactPointerEvent<HTMLElement>>(
    event: Readonly<EventType>,
  ) {
    if (event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointersRef.current.set(event.pointerId, toLocalPoint(event.clientX, event.clientY));
    startGesture();
  }

  function handlePointerMove<EventType extends ReactPointerEvent<HTMLElement>>(
    event: Readonly<EventType>,
  ) {
    if (!pointersRef.current.has(event.pointerId)) return;
    pointersRef.current.set(event.pointerId, toLocalPoint(event.clientX, event.clientY));
    const gesture = gestureRef.current;
    if (!gesture) return;
    const points = [...pointersRef.current.values()];
    const midpoint = getMidpoint(points);
    let next = {
      scale: stateRef.current.scale,
      x: stateRef.current.x + midpoint.x - gesture.midpoint.x,
      y: stateRef.current.y + midpoint.y - gesture.midpoint.y,
    };
    if (points.length > 1 && gesture.distance > 0) {
      const distance = getDistance(points);
      next = zoomAround(next, distance / gesture.distance, midpoint, limits);
      gesture.distance = distance;
    }
    gesture.midpoint = midpoint;
    commit(next);
  }

  function handlePointerEnd<EventType extends ReactPointerEvent<HTMLElement>>(
    event: Readonly<EventType>,
  ) {
    if (!pointersRef.current.has(event.pointerId)) return;
    const gesture = gestureRef.current;
    const endPoint = pointersRef.current.get(event.pointerId);
    const wasSinglePointer = pointersRef.current.size === 1;
    pointersRef.current.delete(event.pointerId);
    const fitsWidth = content.width * stateRef.current.scale <= getViewportSize().width + 1;
    if (wasSinglePointer && gesture && endPoint && canSwipe && fitsWidth && onSwipe) {
      const deltaX = endPoint.x - gesture.startPoint.x;
      const deltaY = endPoint.y - gesture.startPoint.y;
      const isQuick = performance.now() - gesture.startedAt < 600;
      if (isQuick && Math.abs(deltaX) > 60 && Math.abs(deltaY) < Math.abs(deltaX) / 2) {
        onSwipe(deltaX < 0 ? 1 : -1);
      }
    }
    if (pointersRef.current.size > 0) startGesture();
    else gestureRef.current = null;
  }

  return {
    handlers: {
      onPointerCancel: handlePointerEnd,
      onPointerDown: handlePointerDown,
      onPointerMove: handlePointerMove,
      onPointerUp: handlePointerEnd,
    },
    viewportRef,
    zoomBy,
  };
}
