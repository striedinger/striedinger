import type * as React from "react";

import type { DiffSegment } from "./diff-run";

interface DiffSegmentsProps {
  readonly segments: readonly DiffSegment[];
  readonly tone: "added" | "removed";
}

export function DiffSegments({ segments, tone }: DiffSegmentsProps) {
  const starts: number[] = [];
  let position = 0;
  for (const segment of segments) {
    starts.push(position);
    position += segment.text.length;
  }
  const changedClassName =
    tone === "added" ? "rounded-ios-xs bg-ios-green/35" : "rounded-ios-xs bg-ios-red/35";

  return segments.map(function renderSegment(segment, index): React.JSX.Element {
    return (
      <span key={starts[index]} className={segment.changed ? changedClassName : undefined}>
        {segment.text}
      </span>
    );
  });
}
