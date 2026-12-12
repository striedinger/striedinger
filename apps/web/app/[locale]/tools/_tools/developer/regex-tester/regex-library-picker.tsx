"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { RegexLibraryEntry } from "./regex-library";
import type { RegexTesterMessageKey } from "./regex-tester-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { regexLibrary } from "./regex-library";

interface RegexLibraryPickerProps {
  readonly messages: ToolMessages<RegexTesterMessageKey>;
  readonly onPick: (entry: RegexLibraryEntry) => void;
}

export function RegexLibraryPicker({
  messages,
  onPick,
}: RegexLibraryPickerProps): React.JSX.Element {
  return (
    <section aria-label={messages["Pattern library"]} className="flex flex-col gap-2">
      <Text as="h2" className="px-5 text-ios-subheadline font-semibold text-ios-secondary-label">
        {messages["Pattern library"]}
      </Text>
      <div className="flex flex-wrap gap-2 px-1">
        {regexLibrary.map(function renderEntry(entry) {
          return (
            <button
              key={entry.label}
              type="button"
              className={iosChipButtonClassName}
              onClick={function pickEntry() {
                onPick(entry);
              }}
            >
              {messages[entry.label]}
            </button>
          );
        })}
      </div>
    </section>
  );
}
