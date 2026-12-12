"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";

import type { CollectedImage } from "../batch-shared/use-image-collection";

import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { formatBytes } from "../../../../../../lib/format-bytes";
import { ImageThumbnail } from "../batch-shared/image-thumbnail";

interface CompareSlotProps {
  readonly chooseLabel: string;
  readonly emptyLabel: string;
  readonly image: CollectedImage | undefined;
  readonly label: string;
  readonly onFiles: (files: readonly File[]) => void;
}

export function CompareSlot({
  chooseLabel,
  emptyLabel,
  image,
  label,
  onFiles,
}: CompareSlotProps): React.JSX.Element {
  return (
    <section
      aria-label={label}
      className="flex min-w-0 items-center gap-3 rounded-ios-xl bg-ios-grouped-cell px-4 py-3"
    >
      {image ? (
        <ImageThumbnail src={image.url} alt="" className="size-12" />
      ) : (
        <span aria-hidden="true" className="size-12 shrink-0 rounded-ios-sm bg-ios-fill" />
      )}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <Text as="span" className="text-ios-footnote font-semibold text-ios-secondary-label">
          {label}
        </Text>
        <Text as="span" numberOfLines={1} className="text-ios-body text-ios-label">
          {image ? image.file.name : emptyLabel}
        </Text>
        {image ? (
          <Text as="span" className="text-ios-footnote text-ios-secondary-label tabular-nums">
            {`${image.width} × ${image.height} · ${formatBytes(image.file.size)}`}
          </Text>
        ) : null}
      </span>
      <ToolFileButton accept="image/*" label={chooseLabel} onFiles={onFiles} />
    </section>
  );
}
