"use client";
import type * as React from "react";

import { DownloadIcon } from "@workspace/icons/download-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { getNumberFormat } from "../../../../../../lib/intl-cache";

interface DataOutputLabels {
  readonly copied: string;
  readonly copy: string;
  readonly download: string;
  readonly truncated: string;
}

interface DataOutputPaneProps {
  readonly footer?: string | undefined;
  readonly heading: string;
  readonly isPending?: boolean;
  readonly labels: DataOutputLabels;
  readonly locale: string;
  readonly mimeType: string;
  readonly fileName: string;
  readonly value: string;
}

const maximumDisplayedCharacters = 200_000;

export function DataOutputPane({
  fileName,
  footer,
  heading,
  isPending = false,
  labels,
  locale,
  mimeType,
  value,
}: DataOutputPaneProps): React.JSX.Element {
  const isTruncated = value.length > maximumDisplayedCharacters;
  const notes = [
    footer,
    isTruncated
      ? formatMessage(labels.truncated, {
          count: getNumberFormat(locale, {}).format(maximumDisplayedCharacters),
        })
      : undefined,
  ].filter(Boolean);

  return (
    <div
      className={cn(
        "transition-opacity duration-200 motion-reduce:transition-none",
        isPending && "opacity-60",
      )}
    >
      <ToolTextPane
        heading={heading}
        monospace
        size="lg"
        value={isTruncated ? value.slice(0, maximumDisplayedCharacters) : value}
        action={
          <span className="flex items-center gap-2">
            <button
              type="button"
              disabled={!value}
              className={cn(iosChipButtonClassName, "gap-1.5 [&_svg]:size-4")}
              onClick={function downloadOutput() {
                downloadBlob(new Blob([value], { type: mimeType }), fileName);
              }}
            >
              <DownloadIcon aria-hidden="true" />
              {labels.download}
            </button>
            <ToolCopyButton label={labels.copy} copiedLabel={labels.copied} value={value} />
          </span>
        }
        footer={
          notes.length > 0 ? (
            <div aria-live="polite" className="flex flex-col gap-1">
              {notes.map(function renderNote(note) {
                return (
                  <Text key={note} className="text-ios-footnote text-ios-secondary-label">
                    {note}
                  </Text>
                );
              })}
            </div>
          ) : undefined
        }
      />
    </div>
  );
}
