import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

import type { ConsoleLevel } from "./playground-document";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosGroupedPane } from "../../../../../../components/ios/ios-grouped-pane";

export interface PlaygroundConsoleEntry {
  readonly args: readonly string[];
  readonly id: number;
  readonly level: ConsoleLevel;
}

interface PlaygroundConsoleProps {
  readonly clearLabel: string;
  readonly emptyLabel: string;
  readonly entries: readonly PlaygroundConsoleEntry[];
  readonly heading: string;
  readonly onClear: () => void;
}

const levelClassNames: Readonly<Record<ConsoleLevel, string>> = {
  log: "text-ios-label",
  info: "text-ios-tint",
  warn: "bg-ios-orange/10 text-ios-orange",
  error: "bg-ios-red/10 text-ios-red",
  debug: "text-ios-secondary-label",
};

export function PlaygroundConsole({
  clearLabel,
  emptyLabel,
  entries,
  heading,
  onClear,
}: PlaygroundConsoleProps): React.JSX.Element {
  return (
    <IosGroupedPane
      heading={heading}
      headingId="playground-console-heading"
      action={
        <button
          type="button"
          disabled={entries.length === 0}
          className={iosChipButtonClassName}
          onClick={onClear}
        >
          {clearLabel}
        </button>
      }
    >
      {entries.length === 0 ? (
        <Text className="rounded-ios-xl bg-ios-grouped-cell px-4 py-3 text-ios-subheadline text-ios-secondary-label">
          {emptyLabel}
        </Text>
      ) : (
        <ol
          aria-live="polite"
          className="m-0 flex max-h-72 list-none flex-col overflow-y-auto rounded-ios-xl bg-ios-grouped-cell p-0"
        >
          {entries.map(function renderEntry(entry) {
            return (
              <li
                key={entry.id}
                className={cn(
                  "border-b border-ios-separator/50 px-4 py-1.5 font-mono text-ios-footnote break-all whitespace-pre-wrap last:border-b-0",
                  levelClassNames[entry.level],
                )}
              >
                {entry.args.join(" ")}
              </li>
            );
          })}
        </ol>
      )}
    </IosGroupedPane>
  );
}
