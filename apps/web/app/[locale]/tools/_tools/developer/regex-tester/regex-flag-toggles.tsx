"use client";
import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { RegexFlag } from "./regex-run";
import type { RegexTesterMessageKey } from "./regex-tester-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { regexFlags } from "./regex-run";

const flagDescriptions: Record<RegexFlag, RegexTesterMessageKey> = {
  d: "Indices: report group positions",
  g: "Global: find every match",
  i: "Ignore case",
  m: "Multiline: ^ and $ match at line breaks",
  s: "Dot also matches line breaks",
  u: "Unicode: match code points and properties",
  y: "Sticky: match only where the last match ended",
};

interface RegexFlagTogglesProps {
  readonly flags: string;
  readonly messages: ToolMessages<RegexTesterMessageKey>;
  readonly onChange: (flags: string) => void;
}

export function RegexFlagToggles({
  flags,
  messages,
  onChange,
}: RegexFlagTogglesProps): React.JSX.Element {
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="px-5 pb-2 text-ios-subheadline font-semibold text-ios-secondary-label">
        {messages.Flags}
      </legend>
      <div className="flex flex-wrap gap-2 px-1">
        {regexFlags.map(function renderFlag(flag) {
          const isOn = flags.includes(flag);
          return (
            <button
              key={flag}
              type="button"
              aria-pressed={isOn}
              title={messages[flagDescriptions[flag]]}
              className={cn(iosChipButtonClassName, "gap-1.5", isOn && "bg-ios-tint text-white")}
              onClick={function toggleFlag() {
                const next = isOn ? flags.replace(flag, "") : `${flags}${flag}`;
                onChange(
                  regexFlags
                    .filter(function isSelected(candidate) {
                      return next.includes(candidate);
                    })
                    .join(""),
                );
              }}
            >
              <span className="font-mono">{flag}</span>
              <span className="font-normal">{messages[flagDescriptions[flag]]}</span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
