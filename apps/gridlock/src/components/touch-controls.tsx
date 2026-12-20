import type * as React from "react";
import type { PointerEvent } from "react";

import { cn } from "@workspace/ui/lib/utils";
import { useRef, useState } from "react";

import type { GridlockLabels } from "./types";

import { HoldButton } from "./hold-button";
import { glassClassName } from "./surface-styles";

interface TouchControlsProps {
  readonly chargeTier: number;
  readonly labels: GridlockLabels;
  readonly onBrake: (held: boolean) => void;
  readonly onDrift: (held: boolean) => void;
  readonly onGas: (held: boolean) => void;
  readonly onItem: () => void;
  readonly onSteer: (value: number) => void;
  readonly tilt: boolean;
}

const steeringTravel = 70;

const chargeRingClasses = [
  "ring-white/30",
  "ring-ios-blue",
  "ring-ios-orange",
  "ring-ios-purple",
] as const;

export function TouchControls({
  chargeTier,
  labels,
  onBrake,
  onDrift,
  onGas,
  onItem,
  onSteer,
  tilt,
}: TouchControlsProps): React.JSX.Element {
  const steeringPointer = useRef<number | null>(null);
  const origin = useRef(0);
  const knob = useRef<HTMLSpanElement>(null);
  const [anchor, setAnchor] = useState<{ readonly x: number; readonly y: number } | null>(null);

  function moveKnob(offset: number) {
    if (knob.current !== null) knob.current.style.transform = `translateX(${offset}px)`;
  }

  function startSteering<EventType extends PointerEvent<HTMLDivElement>>(
    event: Readonly<EventType>,
  ) {
    if (steeringPointer.current !== null) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    steeringPointer.current = event.pointerId;
    origin.current = event.clientX;
    const bounds = event.currentTarget.getBoundingClientRect();
    setAnchor({ x: event.clientX - bounds.left, y: event.clientY - bounds.top });
    moveKnob(0);
    onSteer(0);
  }

  function steer<EventType extends PointerEvent<HTMLDivElement>>(event: Readonly<EventType>) {
    if (steeringPointer.current !== event.pointerId) return;
    const offset = Math.max(
      -steeringTravel,
      Math.min(steeringTravel, event.clientX - origin.current),
    );
    moveKnob(offset);
    const normalized = offset / steeringTravel;
    onSteer(Math.sign(normalized) * Math.abs(normalized) ** 1.3);
  }

  function stopSteering<EventType extends PointerEvent<HTMLDivElement>>(
    event: Readonly<EventType>,
  ) {
    if (steeringPointer.current !== event.pointerId) return;
    steeringPointer.current = null;
    setAnchor(null);
    onSteer(0);
  }

  return (
    <div className="pointer-events-none absolute inset-0 select-none [-webkit-touch-callout:none]">
      {tilt ? null : (
        <div
          aria-hidden="true"
          className="pointer-events-auto absolute top-1/4 bottom-0 left-0 w-1/2 touch-none"
          onPointerDown={startSteering}
          onPointerMove={steer}
          onPointerUp={stopSteering}
          onPointerCancel={stopSteering}
        >
          {anchor === null ? (
            <span className="absolute bottom-safe-min-8 left-8 flex h-14 w-36 items-center justify-between rounded-full border border-white/25 px-4 text-ios-title3 text-white/50">
              <span aria-hidden="true">‹</span>
              <span aria-hidden="true">›</span>
            </span>
          ) : (
            <span
              className="absolute flex h-16 w-44 -translate-1/2 items-center justify-center rounded-full border border-white/30 bg-black/20"
              style={{ left: anchor.x, top: anchor.y }}
            >
              <span ref={knob} className="size-14 rounded-full bg-white/80 shadow-ios-floating" />
            </span>
          )}
        </div>
      )}
      <div className="absolute right-4 bottom-safe-min-5 flex items-end gap-3">
        <button
          type="button"
          aria-label={labels.item}
          className={cn(
            glassClassName,
            "pointer-events-auto mb-2 flex size-16 touch-none items-center justify-center rounded-full text-ios-subheadline font-bold text-ios-label active:scale-95",
          )}
          onPointerDown={function pressItem() {
            onItem();
          }}
        >
          {labels.item}
        </button>
        <div className="flex flex-col items-center gap-3">
          <HoldButton
            className={cn(
              "size-20 bg-ios-tint text-ios-subheadline font-black text-white uppercase shadow-ios-button ring-4",
              chargeRingClasses[chargeTier] ?? chargeRingClasses[0],
            )}
            label={labels.drift}
            onHold={onDrift}
          />
          <HoldButton
            className={cn(glassClassName, "size-14 text-ios-footnote font-bold text-ios-label")}
            label={labels.brake}
            onHold={onBrake}
          />
        </div>
        <HoldButton
          className="size-28 bg-ios-green text-ios-title3 font-black text-white uppercase shadow-ios-button"
          label={labels.gas}
          onHold={onGas}
        />
      </div>
    </div>
  );
}
