"use client";

import type { ClipPositionStore } from "./clip-position-store";

import { useClipPosition } from "./clip-position-store";
import { ScrubberPlayhead } from "./scrubber-playhead";

interface LiveScrubberPlayheadProps {
  duration: number;
  store: ClipPositionStore;
}

/** A playhead line that follows a position store, re-rendering only itself as playback moves. */
export function LiveScrubberPlayhead({ duration, store }: LiveScrubberPlayheadProps) {
  const position = useClipPosition(store);
  return position === null ? null : <ScrubberPlayhead duration={duration} time={position} />;
}
