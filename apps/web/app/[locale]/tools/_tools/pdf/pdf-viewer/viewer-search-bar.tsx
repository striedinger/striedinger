"use client";

import { ChevronDownIcon } from "@workspace/icons/chevron-down-icon";
import { ChevronUpIcon } from "@workspace/icons/chevron-up-icon";
import { CloseIcon } from "@workspace/icons/close-icon";
import { SearchIcon } from "@workspace/icons/search-icon";
import { Text } from "@workspace/ui/components/text";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PdfViewerMessageKey } from "./pdf-viewer-messages";

import { viewerIconButtonClassName } from "./viewer-button-styles";

interface ViewerSearchBarProps {
  matchCount: number;
  messages: ToolMessages<PdfViewerMessageKey>;
  onClose: () => void;
  onQueryChange: (query: string) => void;
  onStep: (step: 1 | -1) => void;
  query: string;
  status: string;
}

/** The find bar: Enter and Shift+Enter step through matches, Escape closes it. */
export function ViewerSearchBar({
  matchCount,
  messages,
  onClose,
  onQueryChange,
  onStep,
  query,
  status,
}: ViewerSearchBarProps) {
  return (
    <div role="search" className="flex items-center gap-2 border-b border-ios-separator px-3 py-2">
      <label className="relative flex h-9 min-w-0 flex-1 items-center rounded-ios-md bg-ios-fill text-ios-secondary-label">
        <SearchIcon className="pointer-events-none absolute left-2.5 size-4" strokeWidth={2.4} />
        <input
          // oxlint-disable-next-line jsx-a11y/no-autofocus -- The bar opens on request to search right away.
          autoFocus
          type="search"
          enterKeyHint="search"
          aria-label={messages["Find in document"]}
          placeholder={messages["Find in document"]}
          value={query}
          className="size-full bg-transparent pr-2 pl-8 text-ios-body text-ios-label outline-none placeholder:text-ios-secondary-label"
          onChange={function changeQuery(event) {
            onQueryChange(event.target.value);
          }}
          onKeyDown={function handleKey(event) {
            if (event.key === "Enter") {
              event.preventDefault();
              onStep(event.shiftKey ? -1 : 1);
            } else if (event.key === "Escape") {
              event.preventDefault();
              onClose();
            }
          }}
        />
      </label>
      <Text
        as="span"
        aria-live="polite"
        className="min-w-16 text-right text-ios-footnote text-ios-secondary-label tabular-nums"
      >
        {status}
      </Text>
      <button
        type="button"
        aria-label={messages["Previous Match"]}
        disabled={matchCount === 0}
        className={viewerIconButtonClassName}
        onClick={function previousMatch() {
          onStep(-1);
        }}
      >
        <ChevronUpIcon strokeWidth={2.4} />
      </button>
      <button
        type="button"
        aria-label={messages["Next Match"]}
        disabled={matchCount === 0}
        className={viewerIconButtonClassName}
        onClick={function nextMatch() {
          onStep(1);
        }}
      >
        <ChevronDownIcon strokeWidth={2.4} />
      </button>
      <button
        type="button"
        aria-label={messages["Close Search"]}
        className={viewerIconButtonClassName}
        onClick={onClose}
      >
        <CloseIcon strokeWidth={2.4} />
      </button>
    </div>
  );
}
