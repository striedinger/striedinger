"use client";
import type * as React from "react";

import { DownloadIcon } from "@workspace/icons/download-icon";
import { Text } from "@workspace/ui/components/text";

import { IosSkeleton } from "../../../../../../components/ios/ios-skeleton";

interface SimulationTileProps {
  readonly description: string;
  readonly downloadLabel?: string;
  readonly height: number;
  readonly name: string;
  readonly onDownload?: () => void;
  readonly pixels: Uint8ClampedArray | undefined;
  readonly width: number;
}

export function SimulationTile<Props extends SimulationTileProps>({
  description,
  downloadLabel,
  height,
  name,
  onDownload,
  pixels,
  width,
}: Readonly<Props>): React.JSX.Element {
  return (
    <li className="flex min-w-0 flex-col overflow-hidden rounded-ios-xl bg-ios-grouped-cell">
      {pixels ? (
        <canvas
          aria-label={name}
          width={width}
          height={height}
          className="block aspect-auto h-auto w-full"
          ref={function drawPixels<CanvasType extends HTMLCanvasElement>(
            canvas: Readonly<CanvasType> | null,
          ) {
            canvas
              ?.getContext("2d")
              ?.putImageData(new ImageData(new Uint8ClampedArray(pixels), width, height), 0, 0);
          }}
        >
          {name}
        </canvas>
      ) : (
        <span className="block w-full" style={{ aspectRatio: `${width} / ${height}` }}>
          <IosSkeleton className="size-full rounded-none" />
        </span>
      )}
      <div className="flex items-center gap-2 px-3 py-2">
        <span className="flex min-w-0 flex-1 flex-col">
          <Text as="span" className="truncate text-ios-subheadline font-semibold text-ios-label">
            {name}
          </Text>
          <Text as="span" className="truncate text-ios-footnote text-ios-secondary-label">
            {description}
          </Text>
        </span>
        {onDownload ? (
          <button
            type="button"
            aria-label={downloadLabel}
            disabled={!pixels}
            className="flex size-8 shrink-0 items-center justify-center rounded-full bg-ios-fill text-ios-tint outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:opacity-60 disabled:text-ios-tertiary-label [&_svg]:size-4"
            onClick={onDownload}
          >
            <DownloadIcon aria-hidden="true" />
          </button>
        ) : null}
      </div>
    </li>
  );
}
