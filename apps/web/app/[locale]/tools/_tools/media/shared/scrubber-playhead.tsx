interface ScrubberPlayheadProps {
  duration: number;
  time: number;
}

/** The line on a timeline that marks the current playback position. */
export function ScrubberPlayhead({ duration, time }: ScrubberPlayheadProps) {
  const safeDuration = Math.max(duration, 0.001);
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute -inset-y-1 z-10 w-0.5 -translate-x-1/2 rounded-full bg-white shadow-ios-raised"
      style={{ left: `${(Math.min(time, duration) / safeDuration) * 100}%` }}
    />
  );
}
