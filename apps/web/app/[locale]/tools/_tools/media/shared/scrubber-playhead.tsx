import type * as React from "react";
interface ScrubberPlayheadProps {
  readonly duration: number;
  readonly time: number;
}

export function ScrubberPlayhead({ duration, time }: ScrubberPlayheadProps): React.JSX.Element {
  const safeDuration = Math.max(duration, 0.001);
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute -inset-y-1 z-10 w-0.5 -translate-x-1/2 rounded-full bg-white shadow-ios-raised"
      style={{ left: `${(Math.min(time, duration) / safeDuration) * 100}%` }}
    />
  );
}
