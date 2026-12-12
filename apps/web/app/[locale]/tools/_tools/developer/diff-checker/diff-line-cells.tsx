import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";

import type { DiffSide } from "./diff-run";

import { DiffSegments } from "./diff-segments";

interface DiffLineCellsProps {
  readonly side: DiffSide | null;
  readonly tone: "added" | "equal" | "removed";
}

const toneClassNames = {
  added: "bg-ios-green/10",
  equal: "",
  removed: "bg-ios-red/10",
} as const;

export function DiffLineCells({ side, tone }: DiffLineCellsProps): React.JSX.Element {
  if (!side) {
    return (
      <td colSpan={2} className="bg-ios-fill/40">
        <span className="sr-only">–</span>
      </td>
    );
  }
  return (
    <>
      <td
        className={cn(
          "w-px px-2 text-right align-top text-ios-tertiary-label tabular-nums select-none",
          toneClassNames[tone],
        )}
      >
        {side.number}
      </td>
      <td className={cn("px-2 align-top wrap-anywhere whitespace-pre-wrap", toneClassNames[tone])}>
        {tone === "equal" ? (
          side.segments
            .map(function readText(segment) {
              return segment.text;
            })
            .join("")
        ) : (
          <DiffSegments segments={side.segments} tone={tone} />
        )}
      </td>
    </>
  );
}
