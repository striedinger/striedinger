"use client";

import { ChevronDownIcon } from "@workspace/icons/chevron-down-icon";
import { ChevronUpIcon } from "@workspace/icons/chevron-up-icon";
import { CloseIcon } from "@workspace/icons/close-icon";
import { MenuIcon } from "@workspace/icons/menu-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

import type { CollectedImage } from "../batch-shared/use-image-collection";

import {
  batchRowAccessoryClassName,
  batchThumbnailRowClassName,
} from "../batch-shared/batch-row-styles";
import { ImageThumbnail } from "../batch-shared/image-thumbnail";

interface CombineImageRowProps {
  image: CollectedImage;
  index: number;
  isDropTarget: boolean;
  isLast: boolean;
  labels: { moveDown: string; moveUp: string; remove: string };
  onDragOver: () => void;
  onDragStart: () => void;
  onDrop: () => void;
  onMove: (toIndex: number) => void;
  onRemove: () => void;
}

/** One image in the stitching order, which can be dragged or moved up and down. */
export function CombineImageRow({
  image,
  index,
  isDropTarget,
  isLast,
  labels,
  onDragOver,
  onDragStart,
  onDrop,
  onMove,
  onRemove,
}: CombineImageRowProps) {
  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Dragging is a pointer shortcut; the move buttons reorder for keyboards and assistive technology.
    <li
      draggable
      className={cn(
        batchThumbnailRowClassName,
        "cursor-grab active:cursor-grabbing",
        isDropTarget && "bg-ios-tint/10",
      )}
      onDragStart={function startDrag(event) {
        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", image.id);
        onDragStart();
      }}
      onDragOver={function allowDrop(event) {
        if (event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        onDragOver();
      }}
      onDrop={function dropHere(event) {
        if (event.dataTransfer.types.includes("Files")) return;
        event.preventDefault();
        onDrop();
      }}
    >
      <span aria-hidden="true" className="text-ios-tertiary-label [&_svg]:size-4">
        <MenuIcon />
      </span>
      <ImageThumbnail src={image.url} alt="" />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <Text
          as="span"
          numberOfLines={1}
          title={image.file.name}
          className="text-ios-body text-ios-label"
        >
          {`${index + 1}. ${image.file.name}`}
        </Text>
        <Text as="span" className="text-ios-footnote text-ios-secondary-label tabular-nums">
          {`${image.width} × ${image.height}`}
        </Text>
      </span>
      <button
        type="button"
        disabled={index === 0}
        aria-label={`${labels.moveUp} ${image.file.name}`}
        className={cn(batchRowAccessoryClassName, "text-ios-tint disabled:text-ios-tertiary-label")}
        onClick={function moveUp() {
          onMove(index - 1);
        }}
      >
        <ChevronUpIcon strokeWidth={2.6} />
      </button>
      <button
        type="button"
        disabled={isLast}
        aria-label={`${labels.moveDown} ${image.file.name}`}
        className={cn(batchRowAccessoryClassName, "text-ios-tint disabled:text-ios-tertiary-label")}
        onClick={function moveDown() {
          onMove(index + 1);
        }}
      >
        <ChevronDownIcon strokeWidth={2.6} />
      </button>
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
