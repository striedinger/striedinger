"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";

import type { PlayheadStore } from "./playhead-store";
import type { VideoCaption } from "./types";

import { hasText } from "../../../lib/values";
import { findCaptionAt } from "./captions";
import { usePlayheadSelection } from "./playhead-store";

interface VideoCaptionOverlayProps {
  readonly captions: readonly VideoCaption[];
  readonly playhead: PlayheadStore;
}

export function VideoCaptionOverlay({
  captions,
  playhead,
}: VideoCaptionOverlayProps): React.JSX.Element | null {
  const caption = usePlayheadSelection(playhead, function findShowingText(time) {
    const text = findCaptionAt(captions, time)?.text.trim() ?? "";
    return text === "" ? null : text;
  });
  if (!hasText(caption)) return null;
  return (
    <Text
      aria-live="polite"
      className="pointer-events-none absolute inset-x-[8%] bottom-[7%] mx-auto w-fit max-w-[84%] rounded-ios-xs bg-black/70 px-2.5 py-1 text-center text-ios-callout font-semibold whitespace-pre-line text-white"
    >
      {caption}
    </Text>
  );
}
