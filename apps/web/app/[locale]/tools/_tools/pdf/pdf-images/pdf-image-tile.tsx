"use client";
import type * as React from "react";

import { CheckIcon } from "@workspace/icons/check-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useRef } from "react";

interface PdfImageTileProps {
  readonly blob: Blob | undefined;
  readonly detail: string;
  readonly label: string;
  readonly onToggle: () => void;
  readonly selected: boolean;
  readonly title: string;
}

export function PdfImageTile({
  blob,
  detail,
  label,
  onToggle,
  selected,
  title,
}: PdfImageTileProps): React.JSX.Element {
  const imageRef = useRef<HTMLImageElement>(null);

  useEffect(
    function showPreview(): (() => void) | undefined {
      const image = imageRef.current;
      if (!blob || !image) return undefined;
      const objectUrl = URL.createObjectURL(blob);
      image.src = objectUrl;
      return function revokePreviewUrl() {
        image.removeAttribute("src");
        URL.revokeObjectURL(objectUrl);
      };
    },
    [blob],
  );

  return (
    <li className="flex min-w-0 flex-col gap-1.5">
      <button
        type="button"
        aria-label={label}
        aria-pressed={selected}
        disabled={!blob}
        className={cn(
          "relative flex aspect-square items-center justify-center overflow-hidden rounded-ios-md bg-ios-fill bg-[conic-gradient(var(--color-ios-secondary-fill)_25%,transparent_0_50%,var(--color-ios-secondary-fill)_0_75%,transparent_0)] bg-size-[16px_16px] outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/60 disabled:opacity-60",
          selected && "ring-3 ring-ios-tint",
        )}
        onClick={onToggle}
      >
        {blob ? (
          <picture className="contents">
            <img
              ref={imageRef}
              alt=""
              loading="lazy"
              decoding="async"
              className="max-h-full max-w-full object-contain"
            />
          </picture>
        ) : null}
        {blob ? (
          <span
            aria-hidden="true"
            className={cn(
              "absolute top-2 right-2 flex size-6 items-center justify-center rounded-full border-2 border-white shadow-ios-raised [&_svg]:size-3.5",
              selected ? "bg-ios-tint text-white" : "bg-ios-gray5-dark/40 text-transparent",
            )}
          >
            <CheckIcon strokeWidth={3} />
          </span>
        ) : null}
      </button>
      <Text as="span" className="truncate px-0.5 text-ios-footnote text-ios-label tabular-nums">
        {title}
      </Text>
      <Text as="span" className="truncate px-0.5 text-ios-caption1 text-ios-secondary-label">
        {detail}
      </Text>
    </li>
  );
}
