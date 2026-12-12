"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { MarkdownFormatOptions } from "./format-markdown";
import type { MarkdownToolkitMessageKey } from "./markdown-toolkit-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { ownKeys } from "../../../../../../lib/values";
import { formatMarkdown } from "./format-markdown";

interface MarkdownFormatPanelProps {
  readonly markdown: string;
  readonly messages: ToolMessages<MarkdownToolkitMessageKey>;
  readonly onMarkdownChange: (markdown: string) => void;
}

type FormatSwitch = Exclude<keyof MarkdownFormatOptions, "bullet" | "emphasis">;

const switchLabelKeys = {
  atxHeadings: "ATX headings (#)",
  blankLinesAroundBlocks: "Blank lines around blocks",
  trimTrailingSpaces: "Remove trailing spaces",
  collapseBlankLines: "At most one blank line",
  renumberLists: "Renumber ordered lists",
  alignTables: "Align table columns",
} as const satisfies Record<FormatSwitch, MarkdownToolkitMessageKey>;

const formatSwitches = ownKeys(switchLabelKeys);

export function MarkdownFormatPanel({
  markdown,
  messages,
  onMarkdownChange,
}: MarkdownFormatPanelProps): React.JSX.Element {
  const [options, setOptions] = useState<MarkdownFormatOptions>({
    alignTables: true,
    atxHeadings: true,
    blankLinesAroundBlocks: true,
    bullet: "-",
    collapseBlankLines: true,
    emphasis: "*",
    renumberLists: true,
    trimTrailingSpaces: true,
  });
  const debouncedMarkdown = useDebouncedValue(markdown, 200);
  const output = debouncedMarkdown.trim() ? formatMarkdown(debouncedMarkdown, options) : "";

  function updateOptions(changes: Partial<MarkdownFormatOptions>) {
    setOptions(function update(current) {
      return { ...current, ...changes };
    });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2 lg:gap-5">
      <div className="flex min-w-0 flex-col gap-6">
        <ToolTextPane
          heading={messages.Markdown}
          value={markdown}
          monospace
          placeholder={messages["Paste Markdown"]}
          onChange={onMarkdownChange}
        />
        <IosListSection
          className="px-0"
          header={messages.Options}
          footer={messages["Code blocks and front matter are left untouched."]}
        >
          <ToolSelectRow
            label={messages.Bullet}
            value={options.bullet}
            options={[
              { label: "-", value: "-" },
              { label: "*", value: "*" },
              { label: "+", value: "+" },
            ]}
            onChange={function setBullet(bullet) {
              updateOptions({ bullet });
            }}
          />
          <ToolSelectRow
            label={messages.Emphasis}
            value={options.emphasis}
            options={[
              { label: "*italic* **bold**", value: "*" },
              { label: "_italic_ __bold__", value: "_" },
            ]}
            onChange={function setEmphasis(emphasis) {
              updateOptions({ emphasis });
            }}
          />
          {formatSwitches.map(function renderSwitch(name) {
            return (
              <IosSwitchRow
                key={name}
                label={messages[switchLabelKeys[name]]}
                checked={options[name]}
                onCheckedChange={function toggle(checked) {
                  updateOptions({ [name]: checked });
                }}
              />
            );
          })}
        </IosListSection>
      </div>
      <ToolTextPane
        heading={messages.Output}
        value={output}
        monospace
        size="lg"
        action={
          <div className="flex items-center gap-2">
            <button
              type="button"
              className={iosChipButtonClassName}
              disabled={!output || output === markdown}
              onClick={function useOutput() {
                onMarkdownChange(output);
              }}
            >
              {messages["Use as Input"]}
            </button>
            <ToolCopyButton label={messages.Copy} copiedLabel={messages.Copied} value={output} />
          </div>
        }
        footer={
          <Text className="text-ios-footnote text-ios-secondary-label">
            {messages["Everything runs on this device. Nothing is uploaded."]}
          </Text>
        }
      />
    </div>
  );
}
