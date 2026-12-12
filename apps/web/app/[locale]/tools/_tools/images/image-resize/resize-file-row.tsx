"use client";
import type * as React from "react";

import { CloseIcon } from "@workspace/icons/close-icon";
import { DownloadIcon } from "@workspace/icons/download-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

import type { BatchOutcome } from "../batch-shared/use-batch-run";
import type { CollectedImage } from "../batch-shared/use-image-collection";
import type { ResizeResult } from "./resize-image";

import { formatBytes } from "../../../../../../lib/format-bytes";
import {
  batchRowAccessoryClassName,
  batchThumbnailRowClassName,
} from "../batch-shared/batch-row-styles";
import { ImageThumbnail } from "../batch-shared/image-thumbnail";

interface ResizeFileRowProps {
  readonly image: CollectedImage;
  readonly labels: { readonly download: string; readonly remove: string };
  readonly onDownload: () => void;
  readonly onRemove: () => void;
  readonly outcome: BatchOutcome<ResizeResult> | undefined;
  readonly plannedSize: { readonly height: number; readonly width: number };
}

export function ResizeFileRow({
  image,
  labels,
  onDownload,
  onRemove,
  outcome,
  plannedSize,
}: ResizeFileRowProps): React.JSX.Element {
  return (
    <li className={batchThumbnailRowClassName}>
      <ImageThumbnail src={image.url} alt="" />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <Text
          as="span"
          numberOfLines={1}
          title={image.file.name}
          className="text-ios-body text-ios-label"
        >
          {image.file.name}
        </Text>
        <Text
          as="span"
          className={cn(
            "text-ios-footnote tabular-nums",
            outcome?.status === "error" ? "text-ios-red" : "text-ios-secondary-label",
          )}
        >
          {outcome?.status === "error"
            ? outcome.error
            : `${image.width} × ${image.height} → ${outcome?.result.width ?? plannedSize.width} × ${outcome?.result.height ?? plannedSize.height}`}
        </Text>
        <Text as="span" className="text-ios-footnote text-ios-secondary-label tabular-nums">
          {formatBytes(image.file.size)}
          {outcome?.status === "done" ? ` → ${formatBytes(outcome.result.blob.size)}` : null}
        </Text>
      </span>
      {outcome?.status === "done" ? (
        <button
          type="button"
          aria-label={`${labels.download} ${image.file.name}`}
          className={cn(batchRowAccessoryClassName, "text-ios-tint")}
          onClick={onDownload}
        >
          <DownloadIcon />
        </button>
      ) : null}
      <button
        type="button"
        aria-label={`${labels.remove} ${image.file.name}`}
        className={cn(batchRowAccessoryClassName, "text-ios-secondary-label")}
        onClick={onRemove}
      >
        <CloseIcon strokeWidth={2.6} />
      </button>
    </li>
  );
}
