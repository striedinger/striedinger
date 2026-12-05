"use client";

import { Text } from "@workspace/ui/components/text";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { MarkdownLinkKind } from "./markdown-links";
import type { MarkdownToolkitMessageKey } from "./markdown-toolkit-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { getNumberFormat } from "../../../../../../lib/intl-cache";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { DownloadTextButton } from "../shared/download-text-button";
import { MarkdownLinkRow } from "./markdown-link-row";
import { extractMarkdownLinks, toCsv } from "./markdown-links";

interface MarkdownLinksPanelProps {
  locale: string;
  markdown: string;
  messages: ToolMessages<MarkdownToolkitMessageKey>;
  onMarkdownChange: (markdown: string) => void;
}

const kindLabelKeys = {
  autolink: "Autolink",
  definition: "Definition",
  image: "Image",
  link: "Link",
  reference: "Reference",
} as const satisfies Record<MarkdownLinkKind, MarkdownToolkitMessageKey>;

const maximumListedLinks = 500;

/** Lists every link, image, and reference in a document, flagging broken and duplicate ones. */
export function MarkdownLinksPanel({
  locale,
  markdown,
  messages,
  onMarkdownChange,
}: MarkdownLinksPanelProps) {
  const debouncedMarkdown = useDebouncedValue(markdown, 200);
  const entries = extractMarkdownLinks(debouncedMarkdown);
  const integer = getNumberFormat(locale, {});
  const brokenCount = entries.filter(function isBroken(entry) {
    return entry.isBroken;
  }).length;
  const duplicateCount = entries.filter(function isDuplicate(entry) {
    return entry.isDuplicate;
  }).length;

  function getStatus(entry: (typeof entries)[number]) {
    if (entry.isBroken) return messages["Broken reference"];
    if (entry.isDuplicate) return messages["Duplicate URL"];
    return "";
  }

  const csv =
    entries.length > 0
      ? toCsv([
          [messages.Type, messages.Text, messages.URL, messages.Line, messages.Status],
          ...entries.map(function toRow(entry) {
            return [
              messages[kindLabelKeys[entry.kind]],
              entry.text,
              entry.url,
              entry.line,
              getStatus(entry),
            ];
          }),
        ])
      : "";
  const urls = [
    ...new Set(
      entries
        .filter(function hasUrl(entry) {
          return entry.url !== "" && entry.kind !== "definition";
        })
        .map(function getUrl(entry) {
          return entry.url;
        }),
    ),
  ].join("\n");

  return (
    <div className="grid gap-6 lg:grid-cols-2 lg:gap-5">
      <ToolTextPane
        heading={messages.Markdown}
        value={markdown}
        monospace
        size="lg"
        placeholder={messages["Paste Markdown"]}
        onChange={onMarkdownChange}
        footer={
          <Text className="text-ios-footnote text-ios-secondary-label">
            {messages["Everything runs on this device. Nothing is uploaded."]}
          </Text>
        }
      />
      <div className="flex min-w-0 flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2 px-1">
          <Text
            aria-live="polite"
            className="text-ios-footnote text-ios-secondary-label tabular-nums"
          >
            {entries.length > 0
              ? `${formatMessage(messages["{count} links"], { count: integer.format(entries.length) })} · ${formatMessage(
                  messages["{broken} broken · {duplicates} duplicates"],
                  {
                    broken: integer.format(brokenCount),
                    duplicates: integer.format(duplicateCount),
                  },
                )}`
              : messages["No links found"]}
          </Text>
          <div className="flex items-center gap-2">
            <DownloadTextButton
              label={messages["Export CSV"]}
              filename="links.csv"
              type="text/csv"
              value={csv}
            />
            <ToolCopyButton label={messages.Copy} copiedLabel={messages.Copied} value={urls} />
          </div>
        </div>
        {entries.length > 0 ? (
          <IosListSection
            className="px-0"
            footer={
              entries.length > maximumListedLinks
                ? formatMessage(messages["Showing the first {count}."], {
                    count: integer.format(maximumListedLinks),
                  })
                : undefined
            }
          >
            {entries.slice(0, maximumListedLinks).map(function renderEntry(entry) {
              return (
                <MarkdownLinkRow
                  key={entry.id}
                  title={entry.text}
                  url={entry.url}
                  detail={`${messages[kindLabelKeys[entry.kind]]} · ${formatMessage(
                    messages["Line {line}"],
                    {
                      line: integer.format(entry.line),
                    },
                  )}`}
                  issue={getStatus(entry) || undefined}
                  tone={entry.isBroken ? "error" : "warning"}
                />
              );
            })}
          </IosListSection>
        ) : null}
      </div>
    </div>
  );
}
