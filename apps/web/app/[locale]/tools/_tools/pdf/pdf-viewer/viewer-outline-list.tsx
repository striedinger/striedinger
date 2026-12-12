"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

import type { OutlineEntry } from "./read-outline";

interface ViewerOutlineListProps {
  readonly currentPage: number;
  readonly depth?: number;
  readonly entries: readonly OutlineEntry[];
  readonly onNavigate: (pageNumber: number) => void;
}

export function ViewerOutlineList({
  currentPage,
  depth = 0,
  entries,
  onNavigate,
}: ViewerOutlineListProps): React.JSX.Element {
  return (
    <ul className="flex flex-col">
      {entries.map(function renderEntry(entry) {
        const { pageNumber } = entry;
        return (
          <li key={entry.id}>
            <button
              type="button"
              disabled={pageNumber === undefined}
              aria-current={pageNumber === currentPage ? "page" : undefined}
              className={cn(
                "flex w-full items-baseline gap-2 rounded-ios-xs py-1.5 pr-2 text-left outline-none hover:bg-ios-fill focus-visible:ring-2 focus-visible:ring-ios-tint/50 disabled:opacity-50",
                pageNumber === currentPage && "bg-ios-fill",
              )}
              style={{ paddingLeft: 8 + depth * 14 }}
              onClick={function openEntry() {
                if (pageNumber !== undefined) onNavigate(pageNumber);
              }}
            >
              <Text
                as="span"
                className={cn(
                  "min-w-0 flex-1 text-ios-subheadline text-ios-label",
                  depth === 0 && "font-medium",
                )}
              >
                {entry.title}
              </Text>
              {pageNumber === undefined ? null : (
                <Text as="span" className="text-ios-caption1 text-ios-secondary-label tabular-nums">
                  {pageNumber}
                </Text>
              )}
            </button>
            {entry.children.length > 0 ? (
              <ViewerOutlineList
                currentPage={currentPage}
                depth={depth + 1}
                entries={entry.children}
                onNavigate={onNavigate}
              />
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}
