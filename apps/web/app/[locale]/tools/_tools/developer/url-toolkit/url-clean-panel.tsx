"use client";
import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { UrlToolkitMessageKey } from "./url-toolkit-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosGroupedPane } from "../../../../../../components/ios/ios-grouped-pane";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { cleanUrl, parseParameterList, trackingParameters } from "./url-tools";

interface UrlCleanPanelProps {
  readonly messages: ToolMessages<UrlToolkitMessageKey>;
}

const maximumLines = 2_000;

export function UrlCleanPanel({ messages }: UrlCleanPanelProps): React.JSX.Element {
  const [input, setInput] = useState(
    "https://shop.example.com/item/42?color=blue&utm_source=newsletter&utm_medium=email&fbclid=IwAR0abc\nhttps://www.example.com/article?id=7&gclid=Cj0KCQ&ref=homepage",
  );
  const [kept, setKept] = useState<string[]>([]);
  const [extra, setExtra] = useState("");
  const debouncedInput = useDebouncedValue(input, 150);
  const patterns = [
    ...trackingParameters.filter(function isRemoved(name) {
      return !kept.includes(name);
    }),
    ...parseParameterList(extra),
  ];
  const cleanedLines = debouncedInput
    .split("\n")
    .slice(0, maximumLines)
    .map(function cleanLine(line) {
      const result = line.trim() ? cleanUrl(line, patterns) : undefined;
      return result
        ? { text: result.url, removed: result.removed.length }
        : { text: line, removed: 0 };
    });
  const output = cleanedLines
    .map(function readText(line: { readonly text: string; readonly removed: number }) {
      return line.text;
    })
    .join("\n");
  const removedCount = cleanedLines.reduce(function addRemoved(
    total,
    line: { readonly text: string; readonly removed: number },
  ) {
    return total + line.removed;
  }, 0);

  return (
    <>
      <div className="grid gap-6 lg:grid-cols-2 lg:gap-5">
        <ToolTextPane
          heading={messages["URLs to clean"]}
          value={input}
          placeholder={messages["One URL per line"]}
          monospace
          onChange={setInput}
        />
        <ToolTextPane
          heading={messages["Cleaned URLs"]}
          value={output}
          monospace
          action={
            <ToolCopyButton label={messages.Copy} copiedLabel={messages.Copied} value={output} />
          }
          footer={
            <span aria-live="polite">
              {formatMessage(messages["Removed {count} tracking parameters."], {
                count: removedCount,
              })}
            </span>
          }
        />
      </div>
      <IosListSection
        className="px-0"
        footer={messages["Names separated by commas; end with * to match a prefix."]}
      >
        <ToolTextInputRow
          label={messages["Also remove"]}
          value={extra}
          placeholder="campaign_id, aff_*"
          monospace
          onChange={setExtra}
        />
      </IosListSection>
      <IosGroupedPane
        heading={messages["Parameters to remove"]}
        headingId="tracking-parameters-heading"
        footer={messages["Tap a parameter to keep it."]}
      >
        <fieldset
          aria-labelledby="tracking-parameters-heading"
          className="flex flex-wrap gap-2 rounded-ios-xl bg-ios-grouped-cell p-3"
        >
          {trackingParameters.map(function renderParameter(name) {
            const isRemoved = !kept.includes(name);
            return (
              <button
                key={name}
                type="button"
                aria-pressed={isRemoved}
                className={cn(
                  iosChipButtonClassName,
                  "font-mono font-medium",
                  isRemoved ? "bg-ios-tint/15" : "text-ios-secondary-label line-through",
                )}
                onClick={function toggleParameter() {
                  setKept(function updateKept(current: readonly string[]) {
                    return current.includes(name)
                      ? current.filter(function keepOthers(other) {
                          return other !== name;
                        })
                      : [...current, name];
                  });
                }}
              >
                {name}
              </button>
            );
          })}
        </fieldset>
      </IosGroupedPane>
    </>
  );
}
