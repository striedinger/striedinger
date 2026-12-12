"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { MarkdownToolkitMessageKey } from "./markdown-toolkit-messages";

import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { HtmlToMarkdownPanel } from "./html-to-markdown-panel";
import { MarkdownFormatPanel } from "./markdown-format-panel";
import { MarkdownLinksPanel } from "./markdown-links-panel";
import { MarkdownTocPanel } from "./markdown-toc-panel";

interface MarkdownToolkitProps {
  readonly locale: string;
  readonly messages: ToolMessages<MarkdownToolkitMessageKey>;
}

type ToolkitMode = "html" | "toc" | "links" | "format";

export function MarkdownToolkit({ locale, messages }: MarkdownToolkitProps): React.JSX.Element {
  const [mode, setMode] = useState<ToolkitMode>("toc");
  const [markdown, setMarkdown] = useState("");

  return (
    <>
      <IosSegmentedControl
        label={messages.Mode}
        value={mode}
        options={[
          { label: messages.Contents, value: "toc" },
          { label: messages.Links, value: "links" },
          { label: messages.Format, value: "format" },
          { label: messages["HTML to Markdown"], value: "html" },
        ]}
        onChange={setMode}
      />
      {mode === "html" ? (
        <HtmlToMarkdownPanel
          messages={messages}
          onUseMarkdown={function openMarkdown(converted) {
            setMarkdown(converted);
            setMode("format");
          }}
        />
      ) : null}
      {mode === "toc" ? (
        <MarkdownTocPanel markdown={markdown} messages={messages} onMarkdownChange={setMarkdown} />
      ) : null}
      {mode === "links" ? (
        <MarkdownLinksPanel
          locale={locale}
          markdown={markdown}
          messages={messages}
          onMarkdownChange={setMarkdown}
        />
      ) : null}
      {mode === "format" ? (
        <MarkdownFormatPanel
          markdown={markdown}
          messages={messages}
          onMarkdownChange={setMarkdown}
        />
      ) : null}
    </>
  );
}
