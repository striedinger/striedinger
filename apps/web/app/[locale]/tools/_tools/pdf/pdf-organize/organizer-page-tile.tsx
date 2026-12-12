"use client";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type * as React from "react";
import type { DragEvent, KeyboardEvent, MouseEvent } from "react";

import { CheckIcon } from "@workspace/icons/check-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

import type { OrganizerPage } from "./organize-pages";

import { PdfPageThumbnail } from "../shared/pdf-page-thumbnail";

interface OrganizerPageTileProps {
  readonly document: PDFDocumentProxy | undefined;
  readonly dropSide: "before" | "after" | undefined;
  readonly label: string;
  readonly onDragEnd: () => void;
  readonly onDragOverSide: (side: "before" | "after") => void;
  readonly onDragStart: () => void;
  readonly onDrop: (side: "before" | "after") => void;
  readonly onKeyDown: <InputEvent extends KeyboardEvent<HTMLButtonElement>>(
    event: Readonly<InputEvent>,
  ) => void;
  readonly onSelect: <InputEvent extends MouseEvent<HTMLButtonElement>>(
    event: Readonly<InputEvent>,
  ) => void;
  readonly page: OrganizerPage;
  readonly position: number;
  readonly selected: boolean;
}

function getDropSide<EventType extends DragEvent<HTMLElement>>(
  event: Readonly<EventType>,
): "before" | "after" {
  const bounds = event.currentTarget.getBoundingClientRect();
  return event.clientX < bounds.left + bounds.width / 2 ? "before" : "after";
}

export function OrganizerPageTile<Props extends OrganizerPageTileProps>({
  document,
  dropSide,
  label,
  onDragEnd,
  onDragOverSide,
  onDragStart,
  onDrop,
  onKeyDown,
  onSelect,
  page,
  position,
  selected,
}: Readonly<Props>): React.JSX.Element {
  const { source } = page;

  return (
    <li className="relative">
      {dropSide ? (
        <span
          aria-hidden="true"
          className={cn(
            "absolute inset-y-2 z-10 w-1 rounded-full bg-ios-tint",
            dropSide === "before" ? "-left-1.5" : "-right-1.5",
          )}
        />
      ) : null}
      <button
        type="button"
        aria-pressed={selected}
        aria-label={label}
        className={cn(
          "flex w-full flex-col items-center gap-1.5 rounded-ios-lg p-2 outline-none select-none focus-visible:ring-2 focus-visible:ring-ios-tint/60",
          selected ? "bg-ios-tint/15" : "active:bg-ios-fill",
        )}
        draggable
        onClick={onSelect}
        onKeyDown={onKeyDown}
        onDragEnd={onDragEnd}
        onDragStart={function startDrag<EventType extends React.DragEvent<HTMLButtonElement>>(
          event: Readonly<EventType>,
        ) {
          event.dataTransfer.effectAllowed = "move";
          event.dataTransfer.setData("text/plain", page.id);
          onDragStart();
        }}
        onDragOver={function dragOver<EventType extends React.DragEvent<HTMLButtonElement>>(
          event: Readonly<EventType>,
        ) {
          event.preventDefault();
          event.dataTransfer.dropEffect = "move";
          onDragOverSide(getDropSide(event));
        }}
        onDrop={function drop<EventType extends React.DragEvent<HTMLButtonElement>>(
          event: Readonly<EventType>,
        ) {
          event.preventDefault();
          onDrop(getDropSide(event));
        }}
      >
        {source.kind === "pdf" && document ? (
          <PdfPageThumbnail
            alt=""
            className="w-full"
            document={document}
            pageNumber={source.pageNumber}
            rotation={page.rotation}
          />
        ) : (
          <span className="flex aspect-square w-full items-center justify-center">
            <span
              className="max-h-full max-w-full bg-white shadow-ios-raised transition-transform duration-200 ease-ios motion-reduce:transition-none"
              style={{
                aspectRatio:
                  source.kind === "blank" ? `${source.width} / ${source.height}` : "3 / 4",
                height: source.kind === "blank" && source.width > source.height ? "auto" : "100%",
                transform: page.rotation ? `rotate(${page.rotation}deg)` : undefined,
                width: source.kind === "blank" && source.width > source.height ? "100%" : "auto",
              }}
            />
          </span>
        )}
        <Text
          as="span"
          className={cn(
            "rounded-full px-2 text-ios-caption1 font-medium tabular-nums",
            selected ? "bg-ios-tint text-white" : "text-ios-secondary-label",
          )}
        >
          {position}
        </Text>
      </button>
      {selected ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-3 right-3 flex size-6 items-center justify-center rounded-full bg-ios-tint text-white shadow-ios-raised [&_svg]:size-3.5"
        >
          <CheckIcon strokeWidth={3} />
        </span>
      ) : null}
    </li>
  );
}
