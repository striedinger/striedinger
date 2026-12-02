"use client";

import { CloseIcon } from "@workspace/icons/close-icon";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useRef } from "react";

interface ImageFileThumbnailProps {
  file: File;
  isSelected: boolean;
  onRemove: () => void;
  onSelect: () => void;
  removeLabel: string;
}

/** A square thumbnail that selects a batch image, with a button that removes it. */
export function ImageFileThumbnail({
  file,
  isSelected,
  onRemove,
  onSelect,
  removeLabel,
}: ImageFileThumbnailProps) {
  const thumbnailRef = useRef<HTMLButtonElement>(null);

  useEffect(
    function showThumbnail() {
      const thumbnail = thumbnailRef.current;
      if (!thumbnail) return;
      const objectUrl = URL.createObjectURL(file);
      thumbnail.style.backgroundImage = `url("${objectUrl}")`;
      return function revokeThumbnailUrl() {
        URL.revokeObjectURL(objectUrl);
      };
    },
    [file],
  );

  return (
    <li className="relative shrink-0">
      <button
        ref={thumbnailRef}
        type="button"
        aria-label={file.name}
        aria-pressed={isSelected}
        className={cn(
          "block size-16 rounded-ios-md bg-ios-fill bg-cover bg-center outline-none focus-visible:ring-2 focus-visible:ring-ios-tint",
          isSelected && "ring-2 ring-ios-tint ring-offset-2 ring-offset-ios-grouped-background",
        )}
        onClick={onSelect}
      />
      <button
        type="button"
        aria-label={`${removeLabel} ${file.name}`}
        className="absolute -top-1.5 -right-1.5 flex size-5.5 items-center justify-center rounded-full bg-ios-gray text-white shadow-ios-raised outline-none focus-visible:ring-2 focus-visible:ring-ios-tint [&_svg]:size-3"
        onClick={onRemove}
      >
        <CloseIcon aria-hidden="true" strokeWidth={3} />
      </button>
    </li>
  );
}
