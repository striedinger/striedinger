"use client";
import type * as React from "react";

import { ChevronDownIcon } from "@workspace/icons/chevron-down-icon";
import { ChevronUpIcon } from "@workspace/icons/chevron-up-icon";
import { XIcon } from "@workspace/icons/x-icon";
import { Text } from "@workspace/ui/components/text";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { GifMakerMessageKey } from "./gif-maker-messages";

import { BlobImage } from "../../../../../../components/blob-image";
import { formatMessage } from "../../../../../../components/tools/tool-messages";

export interface GifFrame {
  readonly bitmap: ImageBitmap;
  readonly delay?: number | undefined;
  readonly file: File;
  readonly id: string;
}

interface GifFrameRowProps {
  readonly defaultDelay: number;
  readonly frame: GifFrame;
  readonly index: number;
  readonly isFirst: boolean;
  readonly isLast: boolean;
  readonly messages: ToolMessages<GifMakerMessageKey>;
  readonly onDelayChange: (delay: number | undefined) => void;
  readonly onMove: (offset: -1 | 1) => void;
  readonly onRemove: () => void;
}

const iconButtonClassName =
  "flex size-8 shrink-0 items-center justify-center rounded-full text-ios-tint outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:opacity-60 disabled:text-ios-tertiary-label [&_svg]:size-4";

export function GifFrameRow({
  defaultDelay,
  frame,
  index,
  isFirst,
  isLast,
  messages,
  onDelayChange,
  onMove,
  onRemove,
}: GifFrameRowProps): React.JSX.Element {
  const label = formatMessage(messages["Frame {number}"], { number: index + 1 });

  return (
    <li className="relative flex items-center gap-3 px-3 py-2 not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-18 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator">
      <BlobImage
        alt=""
        blob={frame.file}
        className="size-12 shrink-0 rounded-ios-sm bg-ios-tertiary-fill object-cover"
      />
      <span className="flex min-w-0 flex-1 flex-col">
        <Text as="span" className="text-ios-subheadline font-semibold text-ios-label">
          {label}
        </Text>
        <Text as="span" className="truncate text-ios-footnote text-ios-secondary-label">
          {frame.file.name}
        </Text>
      </span>
      <label className="flex shrink-0 items-center gap-1 rounded-ios-sm bg-ios-tertiary-fill px-2 py-1">
        <span className="sr-only">{`${label}: ${messages["Frame delay in ms"]}`}</span>
        <input
          type="number"
          inputMode="numeric"
          min={20}
          step={10}
          placeholder={String(defaultDelay)}
          value={frame.delay ?? ""}
          className="w-14 bg-transparent text-right text-ios-subheadline text-ios-label tabular-nums outline-none placeholder:text-ios-tertiary-label"
          onChange={function changeDelay(event: {
            readonly currentTarget: { readonly valueAsNumber: number };
          }) {
            const value = event.currentTarget.valueAsNumber;
            onDelayChange(Number.isNaN(value) ? undefined : value);
          }}
        />
        <Text as="span" className="text-ios-footnote text-ios-secondary-label">
          ms
        </Text>
      </label>
      <button
        type="button"
        aria-label={`${messages["Move Up"]}: ${label}`}
        disabled={isFirst}
        className={iconButtonClassName}
        onClick={function moveUp() {
          onMove(-1);
        }}
      >
        <ChevronUpIcon aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-label={`${messages["Move Down"]}: ${label}`}
        disabled={isLast}
        className={iconButtonClassName}
        onClick={function moveDown() {
          onMove(1);
        }}
      >
        <ChevronDownIcon aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-label={`${messages.Remove}: ${label}`}
        className={`${iconButtonClassName} text-ios-red`}
        onClick={onRemove}
      >
        <XIcon aria-hidden="true" />
      </button>
    </li>
  );
}
