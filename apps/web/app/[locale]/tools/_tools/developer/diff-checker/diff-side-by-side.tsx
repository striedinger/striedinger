import type * as React from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { DiffCheckerMessageKey } from "./diff-checker-messages";
import type { DiffDisplayItem } from "./diff-run";

import { DiffLineCells } from "./diff-line-cells";
import { describeSkippedLines } from "./diff-skip-label";

interface DiffSideBySideProps {
  readonly items: readonly DiffDisplayItem[];
  readonly messages: ToolMessages<DiffCheckerMessageKey>;
}

function readItemKey(item: DiffDisplayItem) {
  if (item.kind === "skip") return `skip-${item.firstIndex}`;
  return `${item.row.original?.number ?? "-"}:${item.row.modified?.number ?? "-"}`;
}

export function DiffSideBySide({ items, messages }: DiffSideBySideProps): React.JSX.Element {
  return (
    <div className="overflow-x-auto rounded-ios-xl bg-ios-grouped-cell">
      <table className="w-full min-w-xl table-fixed border-collapse font-mono text-ios-footnote text-ios-label">
        <colgroup>
          <col className="w-12" />
          <col />
          <col className="w-12" />
          <col />
        </colgroup>
        <thead className="sr-only">
          <tr>
            <th scope="col" colSpan={2}>
              {messages.Original}
            </th>
            <th scope="col" colSpan={2}>
              {messages.Modified}
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map(function renderItem(item) {
            if (item.kind === "skip") {
              return (
                <tr key={readItemKey(item)}>
                  <td
                    colSpan={4}
                    className="bg-ios-fill/60 px-3 py-1 text-center font-sans text-ios-footnote text-ios-secondary-label"
                  >
                    {describeSkippedLines(item.count, messages)}
                  </td>
                </tr>
              );
            }
            const { row } = item;
            return (
              <tr key={readItemKey(item)}>
                <DiffLineCells
                  side={row.original}
                  tone={row.kind === "equal" ? "equal" : "removed"}
                />
                <DiffLineCells
                  side={row.modified}
                  tone={row.kind === "equal" ? "equal" : "added"}
                />
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
