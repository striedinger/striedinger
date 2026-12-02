"use client";

import type { ReactNode } from "react";

import { ChevronDownIcon } from "@workspace/icons/chevron-down-icon";
import { ChevronUpIcon } from "@workspace/icons/chevron-up-icon";
import { CloseIcon } from "@workspace/icons/close-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

/** The translated button labels of an ordered file list. */
interface OrderedFileLabels {
  moveDown: string;
  moveUp: string;
  remove: string;
}

interface OrderedFileRowProps {
  /** Extra controls under the name, such as a page range field or a password prompt. */
  children?: ReactNode;
  detail: string;
  isDropTarget: boolean;
  isFirst: boolean;
  isLast: boolean;
  labels: OrderedFileLabels;
  leading: ReactNode;
  name: string;
  onDragStart: () => void;
  onDragTarget: () => void;
  onDrop: () => void;
  onMove: (direction: -1 | 1) => void;
  onRemove: () => void;
  position: number;
}

const iconButtonClassName =
  "flex size-8 items-center justify-center rounded-full text-ios-tint outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:bg-ios-fill disabled:text-ios-tertiary-label [&_svg]:size-4";

/** A file in an ordered list, moved with buttons or by dragging its handle area. */
export function OrderedFileRow({
  children,
  detail,
  isDropTarget,
  isFirst,
  isLast,
  labels,
  leading,
  name,
  onDragStart,
  onDragTarget,
  onDrop,
  onMove,
  onRemove,
  position,
}: OrderedFileRowProps) {
  return (
    <li className="relative not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator">
      {isDropTarget ? (
        <span
          aria-hidden="true"
          className="absolute inset-x-4 top-0 h-0.5 rounded-full bg-ios-tint"
        />
      ) : null}
      <div className="flex items-start gap-3 px-4 py-2.5">
        <button
          type="button"
          draggable
          aria-label={`${position}. ${name}`}
          className="flex shrink-0 cursor-grab items-center gap-2 outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:cursor-grabbing"
          onDragStart={function startDrag(event) {
            event.dataTransfer.effectAllowed = "move";
            event.dataTransfer.setData("text/plain", name);
            onDragStart();
          }}
          onDragOver={function dragOver(event) {
            event.preventDefault();
            onDragTarget();
          }}
          onDrop={function drop(event) {
            event.preventDefault();
            onDrop();
          }}
        >
          <Text
            as="span"
            className="w-5 text-right text-ios-footnote text-ios-secondary-label tabular-nums"
          >
            {position}
          </Text>
          {leading}
        </button>
        <span className="flex min-w-0 flex-1 flex-col gap-1.5 pt-0.5">
          <span className="flex min-w-0 flex-col">
            <Text as="span" numberOfLines={1} title={name} className="text-ios-body text-ios-label">
              {name}
            </Text>
            <Text as="span" className="text-ios-footnote text-ios-secondary-label tabular-nums">
              {detail}
            </Text>
          </span>
          {children}
        </span>
        <span className={cn("flex shrink-0 items-center")}>
          <button
            type="button"
            aria-label={labels.moveUp}
            disabled={isFirst}
            className={iconButtonClassName}
            onClick={function moveUp() {
              onMove(-1);
            }}
          >
            <ChevronUpIcon strokeWidth={2.6} />
          </button>
          <button
            type="button"
            aria-label={labels.moveDown}
            disabled={isLast}
            className={iconButtonClassName}
            onClick={function moveDown() {
              onMove(1);
            }}
          >
            <ChevronDownIcon strokeWidth={2.6} />
          </button>
          <button
            type="button"
            aria-label={labels.remove}
            className={cn(iconButtonClassName, "text-ios-red")}
            onClick={onRemove}
          >
            <CloseIcon strokeWidth={2.6} />
          </button>
        </span>
      </div>
    </li>
  );
}
