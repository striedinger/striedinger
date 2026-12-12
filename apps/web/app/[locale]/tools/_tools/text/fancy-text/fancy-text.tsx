"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { FancyTextMessageKey } from "./fancy-text-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { applyFancyStyle, fancyStyleIds, toPlainText, type FancyStyleId } from "./fancy-styles";

interface FancyTextProps {
  readonly messages: ToolMessages<FancyTextMessageKey>;
}

type FancyTextMode = "styles" | "plain";

const styleLabelKeys = {
  bold: "Bold",
  italic: "Italic",
  boldItalic: "Bold Italic",
  script: "Script",
  boldScript: "Bold Script",
  fraktur: "Fraktur",
  boldFraktur: "Bold Fraktur",
  doubleStruck: "Double-Struck",
  monospace: "Monospace",
  sans: "Sans-Serif",
  sansBold: "Sans-Serif Bold",
  sansItalic: "Sans-Serif Italic",
  sansBoldItalic: "Sans-Serif Bold Italic",
  circled: "Circled",
  negativeCircled: "Negative Circled",
  squared: "Squared",
  negativeSquared: "Negative Squared",
  parenthesized: "Parenthesized",
  fullwidth: "Fullwidth",
  smallCaps: "Small Caps",
  superscript: "Superscript",
  subscript: "Subscript",
  upsideDown: "Upside Down",
  strikethrough: "Strikethrough",
  underline: "Underline",
  doubleUnderline: "Double Underline",
  overline: "Overline",
  slashed: "Slashed",
  zalgo: "Glitch",
} as const satisfies Record<FancyStyleId, FancyTextMessageKey>;

const maximumInputCharacters = 5_000;

export function FancyText({ messages }: FancyTextProps): React.JSX.Element {
  const [mode, setMode] = useState<FancyTextMode>("styles");
  const [input, setInput] = useState("");
  const debouncedInput = useDebouncedValue(input, 80);
  const previewText = debouncedInput || messages["Your text here"];
  const plainOutput = mode === "plain" ? toPlainText(debouncedInput) : "";

  return (
    <>
      <IosSegmentedControl
        label={messages.Mode}
        value={mode}
        options={[
          { label: messages.Styles, value: "styles" },
          { label: messages["To plain text"], value: "plain" },
        ]}
        onChange={setMode}
      />
      <ToolTextPane
        heading={messages.Input}
        size="sm"
        value={input}
        maxLength={maximumInputCharacters}
        placeholder={
          mode === "styles"
            ? messages["Type text to style"]
            : messages["Paste styled text to turn it back into plain letters"]
        }
        onChange={setInput}
      />
      {mode === "styles" ? (
        <IosListSection
          className="px-0"
          header={messages.Styles}
          footer={
            <>
              {messages["Tap a style to copy it."]}{" "}
              {
                messages[
                  "Screen readers may read styled characters one by one or skip them, and search may not find them. Keep important information in plain text."
                ]
              }
            </>
          }
        >
          {fancyStyleIds.map(function renderStyle(style) {
            return (
              <ToolCopyValueRow
                key={style}
                label={messages[styleLabelKeys[style]]}
                value={applyFancyStyle(previewText, style)}
                copyLabel={messages.Copy}
                copiedLabel={messages.Copied}
              />
            );
          })}
        </IosListSection>
      ) : (
        <ToolTextPane
          heading={messages.Output}
          size="sm"
          value={plainOutput}
          action={
            <ToolCopyButton
              label={messages.Copy}
              copiedLabel={messages.Copied}
              value={plainOutput}
            />
          }
          footer={
            <Text className="text-ios-footnote text-ios-secondary-label">
              {messages["Everything runs on this device. Nothing is uploaded."]}
            </Text>
          }
        />
      )}
    </>
  );
}
