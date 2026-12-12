"use client";
import type * as React from "react";

import { DownloadIcon } from "@workspace/icons/download-icon";
import { XIcon } from "@workspace/icons/x-icon";
import { Text } from "@workspace/ui/components/text";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { CleanedImage } from "./clean-image-file";
import type { MetadataBlock, MetadataKind } from "./metadata-report";
import type { RemoveMetadataMessageKey } from "./remove-metadata-messages";

import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { formatBytes } from "../../../../../../lib/format-bytes";

export interface CleanItem {
  readonly error?: string;
  readonly file: File;
  readonly id: string;
  readonly result?: CleanedImage;
  readonly status: "pending" | "done" | "error";
}

interface RemoveMetadataRowProps {
  readonly item: CleanItem;
  readonly messages: ToolMessages<RemoveMetadataMessageKey>;
  readonly onRemove: () => void;
}

const kindLabelKeys = {
  exif: "Camera data (EXIF)",
  location: "GPS location",
  xmp: "XMP",
  iptc: "IPTC",
  comment: "Comments",
  text: "Text chunks",
  timestamp: "Timestamp",
  colorProfile: "Color profile",
  thumbnail: "Thumbnail",
  trailer: "Hidden trailing data",
  other: "Other app data",
} as const satisfies Record<MetadataKind, RemoveMetadataMessageKey>;

function listKinds(blocks: readonly MetadataBlock[], messages: RemoveMetadataRowProps["messages"]) {
  const labels = new Set(
    blocks.map(function labelBlock(block) {
      return messages[kindLabelKeys[block.kind]];
    }),
  );
  return [...labels];
}

export function RemoveMetadataRow({
  item,
  messages,
  onRemove,
}: RemoveMetadataRowProps): React.JSX.Element {
  const { result } = item;
  const removedLabels = result ? listKinds(result.removed, messages) : [];
  const keptLabels = result
    ? result.kept.map(function labelKept(block) {
        return block.kind === "exif" ? messages.Orientation : messages[kindLabelKeys[block.kind]];
      })
    : [];
  if (result?.rotated ?? false) keptLabels.push(messages["Rotated pixels"]);

  return (
    <li className="relative flex items-start gap-3 px-4 py-3 not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator">
      <div className="flex min-w-0 flex-1 flex-col gap-1.5" aria-live="polite">
        <Text as="span" className="truncate text-ios-body font-semibold text-ios-label">
          {item.file.name}
        </Text>
        {item.status === "pending" ? (
          <Text as="span" className="text-ios-footnote text-ios-secondary-label">
            {messages["Processing…"]}
          </Text>
        ) : null}
        {item.status === "error" ? (
          <Text as="span" role="alert" className="text-ios-footnote text-ios-red">
            {item.error}
          </Text>
        ) : null}
        {result ? (
          <>
            <Text as="span" className="text-ios-footnote text-ios-secondary-label tabular-nums">
              {formatMessage(messages["{before} → {after}"], {
                before: formatBytes(item.file.size),
                after: formatBytes(result.blob.size),
              })}
            </Text>
            {removedLabels.length > 0 ? (
              <span className="flex flex-wrap items-center gap-1.5">
                <Text as="span" className="text-ios-footnote text-ios-secondary-label">
                  {messages.Removed}
                </Text>
                {removedLabels.map(function renderRemoved(label) {
                  return (
                    <Text
                      as="span"
                      key={label}
                      className="rounded-full bg-ios-red/12 px-2 py-0.5 text-ios-caption1 font-medium text-ios-red"
                    >
                      {label}
                    </Text>
                  );
                })}
              </span>
            ) : (
              <Text as="span" className="text-ios-footnote text-ios-green">
                {messages["No metadata found"]}
              </Text>
            )}
            {keptLabels.length > 0 ? (
              <Text as="span" className="text-ios-footnote text-ios-secondary-label">
                {messages.Kept}: {keptLabels.join(", ")}
              </Text>
            ) : null}
          </>
        ) : null}
      </div>
      <div className="flex shrink-0 items-center gap-1">
        {result ? (
          <button
            type="button"
            aria-label={`${messages.Download} ${item.file.name}`}
            className="flex size-9 items-center justify-center rounded-full text-ios-tint outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:opacity-60 [&_svg]:size-5"
            onClick={function downloadItem() {
              downloadBlob(result.blob, item.file.name);
            }}
          >
            <DownloadIcon aria-hidden="true" />
          </button>
        ) : null}
        <button
          type="button"
          aria-label={`${messages.Remove} ${item.file.name}`}
          className="flex size-9 items-center justify-center rounded-full text-ios-secondary-label outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:opacity-60 [&_svg]:size-4.5"
          onClick={onRemove}
        >
          <XIcon aria-hidden="true" />
        </button>
      </div>
    </li>
  );
}
