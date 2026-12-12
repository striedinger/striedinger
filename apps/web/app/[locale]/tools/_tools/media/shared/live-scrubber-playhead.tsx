"use client";
import type * as React from "react";

import type { ClipPositionStore } from "./clip-position-store";

import { useClipPosition } from "./clip-position-store";
import { ScrubberPlayhead } from "./scrubber-playhead";

interface LiveScrubberPlayheadProps {
  readonly duration: number;
  readonly store: ClipPositionStore;
}

export function LiveScrubberPlayhead({
  duration,
  store,
}: LiveScrubberPlayheadProps): React.JSX.Element | null {
  const position = useClipPosition(store);
  return position === null ? null : <ScrubberPlayhead duration={duration} time={position} />;
}
