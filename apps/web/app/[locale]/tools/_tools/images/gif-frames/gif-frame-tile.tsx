"use client";
import type * as React from "react";

import { CheckIcon } from "@workspace/icons/check-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

import type { CompositedFrame } from "./composite-gif-frames";

import { consumeResult } from "../../../../../../lib/consume-result";
import { fitWithin } from "../generators-shared/fit-size";

interface GifFrameTileProps {
  readonly delayLabel: string;
  readonly frame: CompositedFrame;
  readonly height: number;
  readonly label: string;
  readonly onToggle: () => void;
  readonly selected: boolean;
  readonly width: number;
}

const thumbnailSize = 240;

export function GifFrameTile({
  delayLabel,
  frame,
  height,
  label,
  onToggle,
  selected,
  width,
}: GifFrameTileProps): React.JSX.Element {
  const size = fitWithin(width, height, thumbnailSize, thumbnailSize);

  return (
    <li className="min-w-0">
      <button
        type="button"
        aria-pressed={selected}
        aria-label={`${label}, ${delayLabel}`}
        className={cn(
          "group flex w-full flex-col overflow-hidden rounded-ios-lg bg-ios-grouped-cell text-left outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/60",
          selected && "ring-2 ring-ios-tint",
        )}
        onClick={onToggle}
      >
        <span className="relative flex aspect-square items-center justify-center bg-ios-tertiary-fill bg-[conic-gradient(var(--ios-tertiary-fill)_25%,transparent_0_50%,var(--ios-tertiary-fill)_0_75%,transparent_0)] bg-size-[12px_12px]">
          <canvas
            aria-hidden="true"
            width={size.width}
            height={size.height}
            className="max-h-full max-w-full [image-rendering:pixelated]"
            ref={function drawThumbnail<CanvasType extends HTMLCanvasElement>(
              canvas: Readonly<CanvasType> | null,
            ) {
              if (!canvas) return;
              const image = new ImageData(new Uint8ClampedArray(frame.pixels), width, height);
              void consumeResult(
                createImageBitmap(image, {
                  resizeWidth: size.width,
                  resizeHeight: size.height,
                  resizeQuality: "medium",
                }),
                function drawBitmap(bitmap) {
                  const context = canvas.getContext("2d");
                  context?.clearRect(0, 0, size.width, size.height);
                  context?.drawImage(bitmap, 0, 0);
                  bitmap.close();
                },
              );
            }}
          />
          <span
            aria-hidden="true"
            className={cn(
              "absolute top-1.5 right-1.5 flex size-5.5 items-center justify-center rounded-full border-2 border-white shadow-ios-raised [&_svg]:size-3",
              selected ? "bg-ios-tint text-white" : "bg-ios-fill text-transparent",
            )}
          >
            <CheckIcon strokeWidth={3.5} />
          </span>
        </span>
        <span className="flex items-baseline justify-between gap-2 px-2.5 py-1.5">
          <Text as="span" className="truncate text-ios-footnote font-semibold text-ios-label">
            {label}
          </Text>
          <Text
            as="span"
            className="shrink-0 text-ios-caption1 text-ios-secondary-label tabular-nums"
          >
            {delayLabel}
          </Text>
        </span>
      </button>
    </li>
  );
}
