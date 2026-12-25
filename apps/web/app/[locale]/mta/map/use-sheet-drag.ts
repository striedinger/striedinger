import type * as React from "react";

import { useState } from "react";

const dragDistancePixels = 36;
const flickPixelsPerMillisecond = 0.45;
const tapDistancePixels = 6;

interface SheetDrag {
  readonly startY: number;
  readonly startTime: number;
  readonly offset: number;
}

export function useSheetDrag(
  isExpanded: boolean,
  onExpandedChange: (isExpanded: boolean) => void,
  onClose: () => void,
) {
  const [drag, setDrag] = useState<SheetDrag | null>(null);

  function startDrag<EventType extends React.PointerEvent<HTMLElement>>(
    event: Readonly<EventType>,
  ) {
    event.currentTarget.setPointerCapture(event.pointerId);
    setDrag({ startY: event.clientY, startTime: event.timeStamp, offset: 0 });
  }

  function moveDrag<EventType extends React.PointerEvent>(event: Readonly<EventType>) {
    if (drag) setDrag({ ...drag, offset: event.clientY - drag.startY });
  }

  function endDrag<EventType extends React.PointerEvent>(event: Readonly<EventType>) {
    if (!drag) return;
    const offset = event.clientY - drag.startY;
    const speed = offset / Math.max(1, event.timeStamp - drag.startTime);
    setDrag(null);
    if (Math.abs(offset) < tapDistancePixels) {
      onExpandedChange(!isExpanded);
      return;
    }
    if (offset < -dragDistancePixels || speed < -flickPixelsPerMillisecond) onExpandedChange(true);
    else if (offset > dragDistancePixels || speed > flickPixelsPerMillisecond) {
      if (isExpanded) onExpandedChange(false);
      else onClose();
    }
  }

  function cancelDrag() {
    setDrag(null);
  }

  return { dragOffset: drag?.offset ?? null, startDrag, moveDrag, endDrag, cancelDrag };
}
