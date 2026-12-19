"use client";
import type * as React from "react";
import type { PointerEvent } from "react";

import { cn } from "@workspace/ui/lib/utils";
import { useRef, useState } from "react";

import type { GridlockLabels } from "./types";

import { iosGlassClassName } from "../../../components/ios/ios-glass";

interface TouchControlsProps {
  readonly chargeTier: number;
  readonly labels: GridlockLabels;
  readonly onBrake: (held: boolean) => void;
  readonly onDrift: (held: boolean) => void;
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
  onItem,
  onSteer,
  tilt,
}: TouchControlsProps): React.JSX.Element {
  const steeringPointer = useRef<number | null>(null);
  const origin = useRef(0);
  const knob = useRef<HTMLSpanElement>(null);
  const [anchor, setAnchor] = useState<{ readonly x: number; readonly y: number } | null>(null);
  const [drifting, setDrifting] = useState(false);
  const [braking, setBraking] = useState(false);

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

  function setDrift(held: boolean) {
    setDrifting(held);
    onDrift(held);
  }

  function setBrake(held: boolean) {
    setBraking(held);
    onBrake(held);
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
      <div className="absolute right-4 bottom-safe-min-6 flex items-end gap-3">
        <button
          type="button"
          aria-label={labels.brake}
          aria-pressed={braking}
          className={cn(
            iosGlassClassName,
            "pointer-events-auto flex size-16 touch-none items-center justify-center rounded-full text-ios-footnote font-bold text-ios-label",
            braking && "scale-95 opacity-80",
          )}
          onPointerDown={function pressBrake() {
            setBrake(true);
          }}
          onPointerUp={function releaseBrake() {
            setBrake(false);
          }}
          onPointerCancel={function cancelBrake() {
            setBrake(false);
          }}
          onPointerLeave={function leaveBrake() {
            setBrake(false);
          }}
        >
          {labels.brake}
        </button>
        <div className="flex flex-col items-center gap-3">
          <button
            type="button"
            aria-label={labels.item}
            className={cn(
              iosGlassClassName,
              "pointer-events-auto flex size-18 touch-none items-center justify-center rounded-full text-ios-subheadline font-bold text-ios-label active:scale-95",
            )}
            onPointerDown={function pressItem() {
              onItem();
            }}
          >
            {labels.item}
          </button>
          <button
            type="button"
            aria-label={labels.drift}
            aria-pressed={drifting}
            className={cn(
              "pointer-events-auto flex size-24 touch-none items-center justify-center rounded-full bg-ios-tint text-ios-body font-black text-white uppercase shadow-ios-button ring-4 transition-transform duration-100 motion-reduce:transition-none",
              chargeRingClasses[chargeTier] ?? chargeRingClasses[0],
              drifting && "scale-95",
            )}
            onPointerDown={function pressDrift() {
              setDrift(true);
            }}
            onPointerUp={function releaseDrift() {
              setDrift(false);
            }}
            onPointerCancel={function cancelDrift() {
              setDrift(false);
            }}
            onPointerLeave={function leaveDrift() {
              setDrift(false);
            }}
          >
            {labels.drift}
          </button>
        </div>
      </div>
    </div>
  );
}
