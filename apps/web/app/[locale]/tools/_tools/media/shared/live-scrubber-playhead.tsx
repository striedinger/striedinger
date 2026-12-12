"use client";

import type { ClipPositionStore } from "./clip-position-store";

import { useClipPosition } from "./clip-position-store";
import { ScrubberPlayhead } from "./scrubber-playhead";

interface LiveScrubberPlayheadProps {
  duration: number;
  store: ClipPositionStore;
}

export function LiveScrubberPlayhead({ duration, store }: LiveScrubberPlayheadProps) {
  const position = useClipPosition(store);
  return position === null ? null : <ScrubberPlayhead duration={duration} time={position} />;
}
