"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { TocStyle } from "./markdown-toc";
import type { MarkdownToolkitMessageKey } from "./markdown-toolkit-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { buildTableOfContents, insertTableOfContents } from "./markdown-toc";

interface MarkdownTocPanelProps {
  readonly markdown: string;
  readonly messages: ToolMessages<MarkdownToolkitMessageKey>;
  readonly onMarkdownChange: (markdown: string) => void;
}

type DepthOption = "1" | "2" | "3" | "4" | "5" | "6";

const depthOptions = (["1", "2", "3", "4", "5", "6"] as const).map(function createOption(value) {
  return { label: `H${value}`, value };
});

export function MarkdownTocPanel({
  markdown,
  messages,
  onMarkdownChange,
}: MarkdownTocPanelProps): React.JSX.Element {
  const [maxDepth, setMaxDepth] = useState<DepthOption>("3");
  const [includeTitle, setIncludeTitle] = useState(false);
  const [style, setStyle] = useState<TocStyle>("bullet");
  const [insertAtTop, setInsertAtTop] = useState(false);
  const debouncedMarkdown = useDebouncedValue(markdown, 200);
  const tableOfContents = buildTableOfContents(debouncedMarkdown, {
    includeTitle,
    maxDepth: Number(maxDepth),
    style,
  });
  const output = insertAtTop
    ? insertTableOfContents(debouncedMarkdown, tableOfContents)
    : tableOfContents;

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
          footer={
            messages[
              "Anchors follow GitHub’s rules, including -1, -2 suffixes for repeated headings."
            ]
          }
        >
          <ToolSelectRow
            label={messages["Deepest level"]}
            value={maxDepth}
            options={depthOptions}
            onChange={setMaxDepth}
          />
          <ToolSelectRow
            label={messages["List style"]}
            value={style}
            options={[
              { label: messages.Bullets, value: "bullet" },
              { label: messages.Numbers, value: "numbered" },
            ]}
            onChange={setStyle}
          />
          <IosSwitchRow
            label={messages["Include H1 headings"]}
            checked={includeTitle}
            onCheckedChange={setIncludeTitle}
          />
          <IosSwitchRow
            label={messages["Insert at top of document"]}
            checked={insertAtTop}
            onCheckedChange={setInsertAtTop}
          />
        </IosListSection>
      </div>
      <ToolTextPane
        heading={messages.Output}
        value={output}
        monospace
        size="lg"
        action={
          <ToolCopyButton label={messages.Copy} copiedLabel={messages.Copied} value={output} />
        }
        footer={
          <Text aria-live="polite" className="text-ios-footnote text-ios-secondary-label">
            {debouncedMarkdown.trim() && !tableOfContents
              ? messages["No headings found"]
              : messages["Everything runs on this device. Nothing is uploaded."]}
          </Text>
        }
      />
    </div>
  );
}
