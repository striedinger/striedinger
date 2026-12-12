"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { MarkdownEditorMessageKey } from "./markdown-editor-messages";
import type * as RenderMarkdownModule from "./render-markdown";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosGroupedPane } from "../../../../../../components/ios/ios-grouped-pane";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { consumeResult } from "../../../../../../lib/consume-result";
import { getNumberFormat } from "../../../../../../lib/intl-cache";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { DownloadTextButton } from "../shared/download-text-button";
import {
  applyMarkdownFormat,
  buildStandaloneHtml,
  countMarkdownWords,
  getDocumentTitle,
  type MarkdownFormat,
  type TextSelection,
} from "./markdown-editing";
import { MarkdownPreview } from "./markdown-preview";
import { MarkdownToolbar } from "./markdown-toolbar";

interface MarkdownEditorProps {
  readonly locale: string;
  readonly messages: ToolMessages<MarkdownEditorMessageKey>;
}

type EditorPane = "write" | "preview";

const maximumFileBytes = 5_000_000;
const readingWordsPerMinute = 230;
const shortcutFormats: Readonly<Record<string, MarkdownFormat>> = {
  b: "bold",
  i: "italic",
  k: "link",
};

function toFileName(title: string | undefined) {
  const slug = (title ?? "")
    .normalize("NFKD")
    .replaceAll(/\p{M}/gu, "")
    .toLowerCase()
    .replaceAll(/[^\p{L}\p{N}]+/gu, "-")
    .replaceAll(/^-+|-+$/gu, "")
    .slice(0, 60);
  return slug || "document";
}

export function MarkdownEditor({ locale, messages }: MarkdownEditorProps): React.JSX.Element {
  const [markdown, setMarkdown] = useState("");
  const [rendered, setRendered] = useState({ html: "" });
  const [pane, setPane] = useState<EditorPane>("write");
  const [isPreviewExpanded, setIsPreviewExpanded] = useState(false);
  const [fileError, setFileError] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const pendingSelectionRef = useRef<TextSelection | null>(null);
  const debouncedMarkdown = useDebouncedValue(markdown, 200);
  const html = debouncedMarkdown.trim() ? rendered.html : "";
  const words = countMarkdownWords(debouncedMarkdown, locale);
  const integer = getNumberFormat(locale, {});
  const title = getDocumentTitle(debouncedMarkdown);
  const fileName = toFileName(title);

  useEffect(
    function renderPreview(): (() => void) | undefined {
      if (!debouncedMarkdown.trim()) return undefined;
      let isCurrent = true;
      void consumeResult(
        import("./render-markdown").then(function render<
          InputProps extends typeof RenderMarkdownModule,
        >({ renderMarkdownToHtml }: Readonly<InputProps>) {
          return renderMarkdownToHtml(debouncedMarkdown);
        }),
        function showHtml(nextHtml) {
          if (isCurrent) setRendered({ html: nextHtml });
        },
      );
      return function ignoreStaleRender() {
        isCurrent = false;
      };
    },
    [debouncedMarkdown],
  );

  useLayoutEffect(
    function restoreSelection() {
      const selection = pendingSelectionRef.current;
      const textarea = textareaRef.current;
      if (!selection || !textarea || selection.text !== markdown) return;
      pendingSelectionRef.current = null;
      textarea.focus();
      textarea.setSelectionRange(selection.selectionStart, selection.selectionEnd);
    },
    [markdown],
  );

  function applyFormat(format: MarkdownFormat) {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const next = applyMarkdownFormat(
      {
        selectionEnd: textarea.selectionEnd,
        selectionStart: textarea.selectionStart,
        text: markdown,
      },
      format,
      messages.Column,
    );
    pendingSelectionRef.current = next;
    setMarkdown(next.text);
  }

  function handleKeyDown<EventType extends KeyboardEvent<HTMLTextAreaElement>>(
    event: Readonly<EventType>,
  ) {
    if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
    const format = shortcutFormats[event.key.toLowerCase()];
    if (!format) return;
    event.preventDefault();
    applyFormat(format);
  }

  const standaloneHtml = html ? buildStandaloneHtml(html, title ?? fileName, locale) : "";
  const isEditorHidden = isPreviewExpanded;

  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <ToolFileButton
          label={messages["Open File"]}
          accept=".md,.markdown,.mdown,.txt,text/markdown,text/plain"
          onFiles={function openFile([file]) {
            if (!file) return;
            if (file.size > maximumFileBytes) {
              setFileError(true);
              return;
            }
            void consumeResult(
              file.text(),
              function loadText(text) {
                setFileError(false);
                setMarkdown(text);
              },
              function showError() {
                setFileError(true);
              },
            );
          }}
        />
        <DownloadTextButton
          label=".md"
          filename={`${fileName}.md`}
          type="text/markdown"
          value={markdown}
        />
        <DownloadTextButton
          label=".html"
          filename={`${fileName}.html`}
          type="text/html"
          value={standaloneHtml}
        />
        <ToolCopyButton label={messages["Copy HTML"]} copiedLabel={messages.Copied} value={html} />
        <button
          type="button"
          aria-pressed={isPreviewExpanded}
          className={cn(iosChipButtonClassName, "ml-auto hidden lg:flex")}
          onClick={function togglePreviewWidth() {
            setIsPreviewExpanded(!isPreviewExpanded);
          }}
        >
          {isPreviewExpanded ? messages["Show Editor"] : messages["Expand Preview"]}
        </button>
      </div>
      {fileError ? (
        <Text role="alert" className="px-1 text-ios-footnote text-ios-red">
          {messages["This file could not be read."]}
        </Text>
      ) : null}
      <IosSegmentedControl
        className="lg:hidden"
        label={messages.View}
        value={pane}
        options={[
          { label: messages.Write, value: "write" },
          { label: messages.Preview, value: "preview" },
        ]}
        onChange={setPane}
      />
      <div className={cn("grid gap-6 lg:gap-5", !isEditorHidden && "lg:grid-cols-2")}>
        <div
          className={cn(
            "min-w-0 flex-col",
            pane === "write" ? "flex" : "hidden",
            isEditorHidden ? "lg:hidden" : "lg:flex",
          )}
        >
          <IosGroupedPane heading={messages.Markdown} headingId="markdown-editor-heading">
            <div className="flex flex-col overflow-hidden rounded-ios-xl bg-ios-grouped-cell transition-shadow duration-150 focus-within:ring-2 focus-within:ring-ios-tint/35 motion-reduce:transition-none">
              <MarkdownToolbar messages={messages} onFormat={applyFormat} />
              <textarea
                ref={textareaRef}
                aria-labelledby="markdown-editor-heading"
                value={markdown}
                placeholder={messages["Write Markdown here"]}
                spellCheck
                className="block h-88 w-full resize-y bg-transparent px-4 py-3.5 font-mono text-ios-subheadline text-ios-label caret-ios-tint outline-none placeholder:text-ios-tertiary-label lg:h-128"
                onKeyDown={handleKeyDown}
                onChange={function updateMarkdown(event: {
                  readonly currentTarget: { readonly value: string };
                }) {
                  setMarkdown(event.currentTarget.value);
                }}
              />
            </div>
          </IosGroupedPane>
        </div>
        <div className={cn("min-w-0 flex-col", pane === "preview" ? "flex" : "hidden", "lg:flex")}>
          <IosGroupedPane heading={messages.Preview} headingId="markdown-preview-heading">
            <MarkdownPreview
              label={messages.Preview}
              emptyLabel={messages["Nothing to preview yet"]}
              html={html}
            />
          </IosGroupedPane>
        </div>
      </div>
      <div className="flex flex-col gap-1 px-1">
        <Text
          aria-live="polite"
          className="text-ios-footnote text-ios-secondary-label tabular-nums"
        >
          {[
            formatMessage(messages["{count} words"], { count: integer.format(words) }),
            formatMessage(messages["{count} characters"], {
              count: integer.format(Array.from(debouncedMarkdown).length),
            }),
            formatMessage(messages["{count} min read"], {
              count: integer.format(
                words ? Math.max(1, Math.round(words / readingWordsPerMinute)) : 0,
              ),
            }),
          ].join(" · ")}
        </Text>
        <Text className="text-ios-footnote text-ios-secondary-label">
          {messages["Your draft stays in this tab and is not saved. Download it to keep it."]}{" "}
          {messages["Everything runs on this device. Nothing is uploaded."]}
        </Text>
      </div>
    </>
  );
}
