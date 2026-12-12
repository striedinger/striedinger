"use client";
import type * as React from "react";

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
  readonly image: CollectedImage;
  readonly index: number;
  readonly isDropTarget: boolean;
  readonly isLast: boolean;
  readonly labels: { readonly moveDown: string; readonly moveUp: string; readonly remove: string };
  readonly onDragOver: () => void;
  readonly onDragStart: () => void;
  readonly onDrop: () => void;
  readonly onMove: (toIndex: number) => void;
  readonly onRemove: () => void;
}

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
}: CombineImageRowProps): React.JSX.Element {
  return (
    <li>
      <div
        role="presentation"
        draggable
        className={cn(
          batchThumbnailRowClassName,
          "cursor-grab active:cursor-grabbing",
          isDropTarget && "bg-ios-tint/10",
        )}
        onDragStart={function startDrag<EventType extends React.DragEvent<HTMLDivElement>>(
          event: Readonly<EventType>,
        ) {
          event.dataTransfer.effectAllowed = "move";
          event.dataTransfer.setData("text/plain", image.id);
          onDragStart();
        }}
        onDragOver={function allowDrop<EventType extends React.DragEvent<HTMLDivElement>>(
          event: Readonly<EventType>,
        ) {
          if (event.dataTransfer.types.includes("Files")) return;
          event.preventDefault();
          onDragOver();
        }}
        onDrop={function dropHere<EventType extends React.DragEvent<HTMLDivElement>>(
          event: Readonly<EventType>,
        ) {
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
          className={cn(
            batchRowAccessoryClassName,
            "text-ios-tint disabled:text-ios-tertiary-label",
          )}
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
          className={cn(
            batchRowAccessoryClassName,
            "text-ios-tint disabled:text-ios-tertiary-label",
          )}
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
      </div>
    </li>
  );
}
