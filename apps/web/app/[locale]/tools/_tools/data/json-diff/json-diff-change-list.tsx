import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { JsonDiffMessageKey } from "./json-diff-messages";
import type { JsonDiffRow } from "./process-json-diff";

interface JsonDiffChangeListProps {
  messages: ToolMessages<JsonDiffMessageKey>;
  rows: readonly JsonDiffRow[];
}

const kindLabelKeys = {
  added: "Added",
  removed: "Removed",
  changed: "Changed",
} as const satisfies Record<JsonDiffRow["kind"], JsonDiffMessageKey>;

const kindClassNames: Readonly<Record<JsonDiffRow["kind"], string>> = {
  added: "bg-ios-green",
  removed: "bg-ios-red",
  changed: "bg-ios-orange",
};

/** Every added, removed, and changed path, with the values before and after. */
export function JsonDiffChangeList({ messages, rows }: JsonDiffChangeListProps) {
  return (
    <ul className="m-0 flex list-none flex-col overflow-hidden rounded-ios-xl bg-ios-grouped-cell p-0">
      {rows.map(function renderRow(row) {
        return (
          <li
            key={row.id}
            className="relative flex flex-col gap-1 px-4 py-2.5 not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator"
          >
            <span className="flex items-center gap-2">
              <span
                aria-hidden="true"
                className={cn("size-2 shrink-0 rounded-full", kindClassNames[row.kind])}
              />
              <Text as="span" className="text-ios-footnote font-semibold text-ios-secondary-label">
                {messages[kindLabelKeys[row.kind]]}
              </Text>
              <Text
                as="span"
                family="mono"
                className="min-w-0 text-ios-subheadline wrap-anywhere text-ios-label"
              >
                {row.path}
              </Text>
            </span>
            {row.before === undefined ? null : (
              <Text
                family="mono"
                className="pl-4 text-ios-footnote wrap-anywhere text-ios-secondary-label"
              >
                <span className="text-ios-red">−</span> {row.before}
              </Text>
            )}
            {row.after === undefined ? null : (
              <Text family="mono" className="pl-4 text-ios-footnote wrap-anywhere text-ios-label">
                <span className="text-ios-green">+</span> {row.after}
              </Text>
            )}
          </li>
        );
      })}
    </ul>
  );
}
