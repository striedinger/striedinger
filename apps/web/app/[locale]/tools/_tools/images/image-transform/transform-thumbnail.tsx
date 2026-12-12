"use client";
import type * as React from "react";

import { CloseIcon } from "@workspace/icons/close-icon";
import { DownloadIcon } from "@workspace/icons/download-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useRef } from "react";

import type { BatchOutcome } from "../batch-shared/use-batch-run";
import type { CollectedImage } from "../batch-shared/use-image-collection";
import type { TransformResult } from "./render-transform";

import { ToolPreviewSurface } from "../../../../../../components/tools/tool-preview-surface";
import { batchRowAccessoryClassName } from "../batch-shared/batch-row-styles";
import { renderTransform } from "./render-transform";
import { planTransform, type TransformOptions } from "./transform-geometry";

interface TransformThumbnailProps {
  readonly fill: string | null;
  readonly image: CollectedImage;
  readonly labels: { readonly download: string; readonly remove: string };
  readonly onDownload: () => void;
  readonly onRemove: () => void;
  readonly options: TransformOptions;
  readonly outcome: BatchOutcome<TransformResult> | undefined;
}

export function TransformThumbnail({
  fill,
  image,
  labels,
  onDownload,
  onRemove,
  options,
  outcome,
}: TransformThumbnailProps): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const plan = planTransform(image.width, image.height, options);

  useEffect(
    function drawPreview() {
      const canvas = canvasRef.current;
      const { bitmap } = image;
      if (!canvas || !bitmap) return;
      const rendered = renderTransform(bitmap, options, fill, bitmap.width / image.width);
      canvas.width = rendered.width;
      canvas.height = rendered.height;
      canvas.getContext("2d")?.drawImage(rendered, 0, 0);
    },
    [fill, image, options],
  );

  return (
    <li className="flex min-w-0 flex-col gap-1.5">
      <ToolPreviewSurface className="relative aspect-square p-2">
        <canvas
          ref={canvasRef}

          aria-label={image.file.name}
          className="max-h-full max-w-full rounded-ios-xs object-contain shadow-ios-raised"
        >
          {image.file.name}
        </canvas>
        <span className="absolute top-1.5 right-1.5 flex gap-1.5">
          {outcome?.status === "done" ? (
            <button
              type="button"
              aria-label={`${labels.download} ${image.file.name}`}
              className={cn(batchRowAccessoryClassName, "size-8 text-ios-tint")}
              onClick={onDownload}
            >
              <DownloadIcon />
            </button>
          ) : null}
          <button
            type="button"
            aria-label={`${labels.remove} ${image.file.name}`}
            className={cn(batchRowAccessoryClassName, "size-8 text-ios-secondary-label")}
            onClick={onRemove}
          >
            <CloseIcon strokeWidth={2.6} />
          </button>
        </span>
      </ToolPreviewSurface>
      <Text
        as="span"
        numberOfLines={1}
        title={image.file.name}
        className="px-1 text-ios-footnote text-ios-label"
      >
        {image.file.name}
      </Text>
      <Text
        as="span"
        className={cn(
          "px-1 text-ios-caption1 tabular-nums",
          outcome?.status === "error" ? "text-ios-red" : "text-ios-secondary-label",
        )}
      >
        {outcome?.status === "error" ? outcome.error : `${plan.width} × ${plan.height}`}
      </Text>
    </li>
  );
}
