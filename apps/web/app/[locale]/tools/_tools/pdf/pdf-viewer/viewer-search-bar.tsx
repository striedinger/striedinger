"use client";
import type * as React from "react";

import { ChevronDownIcon } from "@workspace/icons/chevron-down-icon";
import { ChevronUpIcon } from "@workspace/icons/chevron-up-icon";
import { CloseIcon } from "@workspace/icons/close-icon";
import { SearchIcon } from "@workspace/icons/search-icon";
import { Text } from "@workspace/ui/components/text";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PdfViewerMessageKey } from "./pdf-viewer-messages";

import { viewerIconButtonClassName } from "./viewer-button-styles";

interface ViewerSearchBarProps {
  readonly matchCount: number;
  readonly messages: ToolMessages<PdfViewerMessageKey>;
  readonly onClose: () => void;
  readonly onQueryChange: (query: string) => void;
  readonly onStep: (step: 1 | -1) => void;
  readonly query: string;
  readonly status: string;
}

export function ViewerSearchBar({
  matchCount,
  messages,
  onClose,
  onQueryChange,
  onStep,
  query,
  status,
}: ViewerSearchBarProps): React.JSX.Element {
  return (
    <search className="flex items-center gap-2 border-b border-ios-separator px-3 py-2">
      <label className="relative flex h-9 min-w-0 flex-1 items-center rounded-ios-md bg-ios-fill text-ios-secondary-label">
        <SearchIcon className="pointer-events-none absolute left-2.5 size-4" strokeWidth={2.4} />
        <input
          ref={focusSearchField}
          type="search"
          enterKeyHint="search"
          aria-label={messages["Find in document"]}
          placeholder={messages["Find in document"]}
          value={query}
          className="size-full bg-transparent pr-2 pl-8 text-ios-body text-ios-label outline-none placeholder:text-ios-secondary-label"
          onChange={function changeQuery(event: { readonly target: { readonly value: string } }) {
            onQueryChange(event.target.value);
          }}
          onKeyDown={function handleKey<EventType extends React.KeyboardEvent<HTMLInputElement>>(
            event: Readonly<EventType>,
          ) {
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
    </search>
  );
}

function focusSearchField<FieldType extends HTMLInputElement>(field: Readonly<FieldType> | null) {
  field?.focus();
}
