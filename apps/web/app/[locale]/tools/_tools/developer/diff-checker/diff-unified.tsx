import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { DiffCheckerMessageKey } from "./diff-checker-messages";
import type { DiffDisplayItem, DiffSegment } from "./diff-run";

import { DiffSegments } from "./diff-segments";
import { describeSkippedLines } from "./diff-skip-label";

interface DiffUnifiedProps {
  readonly items: readonly DiffDisplayItem[];
  readonly messages: ToolMessages<DiffCheckerMessageKey>;
}

type UnifiedLine =
  | {
      readonly kind: "added" | "equal" | "removed";
      readonly key: string;
      readonly modifiedNumber: number | null;
      readonly originalNumber: number | null;
      readonly segments: readonly DiffSegment[];
    }
  | { readonly kind: "skip"; readonly key: string; readonly count: number };

function toUnifiedLines(items: readonly DiffDisplayItem[]) {
  const lines: UnifiedLine[] = [];
  let pendingAdded: UnifiedLine[] = [];

  function flushAdded() {
    lines.push(...pendingAdded);
    pendingAdded = [];
  }

  for (const item of items) {
    if (item.kind === "skip") {
      flushAdded();
      lines.push({ kind: "skip", key: `skip-${item.firstIndex}`, count: item.count });
      continue;
    }
    const { row } = item;
    if (row.kind === "equal") {
      flushAdded();
      lines.push({
        kind: "equal",
        key: `=${row.original.number}`,
        modifiedNumber: row.modified.number,
        originalNumber: row.original.number,
        segments: row.original.segments,
      });
      continue;
    }
    if (row.original) {
      lines.push({
        kind: "removed",
        key: `-${row.original.number}`,
        modifiedNumber: null,
        originalNumber: row.original.number,
        segments: row.original.segments,
      });
    }
    if (row.modified) {
      pendingAdded.push({
        kind: "added",
        key: `+${row.modified.number}`,
        modifiedNumber: row.modified.number,
        originalNumber: null,
        segments: row.modified.segments,
      });
    }
  }
  flushAdded();
  return lines;
}

const signs = { added: "+", equal: " ", removed: "−" } as const;
const lineClassNames = { added: "bg-ios-green/10", equal: "", removed: "bg-ios-red/10" } as const;

export function DiffUnified({ items, messages }: DiffUnifiedProps): React.JSX.Element {
  return (
    <div className="overflow-x-auto rounded-ios-xl bg-ios-grouped-cell">
      <table className="w-full border-collapse font-mono text-ios-footnote text-ios-label">
        <tbody>
          {toUnifiedLines(items).map(function renderLine(line) {
            if (line.kind === "skip") {
              return (
                <tr key={line.key}>
                  <td
                    colSpan={4}
                    className="bg-ios-fill/60 px-3 py-1 text-center font-sans text-ios-secondary-label"
                  >
                    {describeSkippedLines(line.count, messages)}
                  </td>
                </tr>
              );
            }
            return (
              <tr key={line.key} className={lineClassNames[line.kind]}>
                <td className="w-px px-2 text-right align-top text-ios-tertiary-label tabular-nums select-none">
                  {line.originalNumber}
                </td>
                <td className="w-px px-2 text-right align-top text-ios-tertiary-label tabular-nums select-none">
                  {line.modifiedNumber}
                </td>
                <td
                  aria-hidden="true"
                  className={cn(
                    "w-px px-1 align-top select-none",
                    line.kind === "added" && "text-ios-green",
                    line.kind === "removed" && "text-ios-red",
                  )}
                >
                  {signs[line.kind]}
                </td>
                <td className="px-2 align-top wrap-anywhere whitespace-pre-wrap">
                  {line.kind === "equal" ? (
                    line.segments
                      .map(function readText(segment) {
                        return segment.text;
                      })
                      .join("")
                  ) : (
                    <DiffSegments segments={line.segments} tone={line.kind} />
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
