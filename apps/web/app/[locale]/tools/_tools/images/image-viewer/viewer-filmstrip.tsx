"use client";
import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useRef } from "react";

import type { CollectedImage } from "../batch-shared/use-image-collection";

import { ImageThumbnail } from "../batch-shared/image-thumbnail";

interface ViewerFilmstripProps {
  readonly currentIndex: number;
  readonly images: readonly CollectedImage[];
  readonly label: string;
  readonly onSelect: (index: number) => void;
}

export function ViewerFilmstrip({
  currentIndex,
  images,
  label,
  onSelect,
}: ViewerFilmstripProps): React.JSX.Element {
  const listRef = useRef<HTMLUListElement>(null);

  useEffect(
    function revealCurrent() {
      const current = listRef.current?.children[currentIndex];
      if (!(current instanceof HTMLElement)) return;
      const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      current.scrollIntoView({
        behavior: reduceMotion ? "auto" : "smooth",
        block: "nearest",
        inline: "center",
      });
    },
    [currentIndex],
  );

  return (
    <ul ref={listRef} aria-label={label} className="flex gap-2 overflow-x-auto px-1 py-2">
      {images.map(function renderThumbnail(image, index) {
        const isCurrent = index === currentIndex;
        return (
          <li key={image.id} className="shrink-0">
            <button
              type="button"
              aria-current={isCurrent ? "true" : undefined}
              aria-label={image.file.name}
              title={image.file.name}
              className={cn(
                "block rounded-ios-sm outline-none focus-visible:ring-2 focus-visible:ring-ios-tint",
                isCurrent
                  ? "ring-2 ring-ios-tint ring-offset-2 ring-offset-ios-grouped-background"
                  : "opacity-70",
              )}
              onClick={function selectImage() {
                onSelect(index);
              }}
            >
              <ImageThumbnail src={image.url} alt="" className="size-14" />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
