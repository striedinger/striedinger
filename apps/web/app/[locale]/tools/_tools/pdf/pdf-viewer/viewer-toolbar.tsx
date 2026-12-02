"use client";

import { ChevronLeftIcon } from "@workspace/icons/chevron-left-icon";
import { ChevronRightIcon } from "@workspace/icons/chevron-right-icon";
import { ListIcon } from "@workspace/icons/list-icon";
import { PlayFillIcon } from "@workspace/icons/play-fill-icon";
import { PlusIcon } from "@workspace/icons/plus-icon";
import { SearchIcon } from "@workspace/icons/search-icon";
import { Text } from "@workspace/ui/components/text";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PdfViewerMessageKey } from "./pdf-viewer-messages";
import type { ZoomMode } from "./viewer-geometry";

import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { viewerIconButtonClassName } from "./viewer-button-styles";
import { cssPixelsPerPoint, stepZoomPercent, zoomPercentages } from "./viewer-geometry";

interface ViewerToolbarProps {
  isOutlineOpen: boolean;
  isSearchOpen: boolean;
  messages: ToolMessages<PdfViewerMessageKey>;
  onPageChange: (pageNumber: number) => void;
  onPresent: () => void;
  onToggleOutline: () => void;
  onToggleSearch: () => void;
  onZoomChange: (zoom: ZoomMode) => void;
  pageCount: number;
  pageNumber: number;
  scale: number;
  zoom: ZoomMode;
}

/** Outline and search toggles, page navigation, zoom, and the presentation button. */
export function ViewerToolbar({
  isOutlineOpen,
  isSearchOpen,
  messages,
  onPageChange,
  onPresent,
  onToggleOutline,
  onToggleSearch,
  onZoomChange,
  pageCount,
  pageNumber,
  scale,
  zoom,
}: ViewerToolbarProps) {
  const percent = Math.round((scale / cssPixelsPerPoint) * 100);
  const zoomValue = typeof zoom === "number" ? String(zoom) : zoom;
  const presets: number[] = [...zoomPercentages];
  if (typeof zoom === "number" && !presets.includes(zoom)) presets.push(zoom);

  function commitPage(input: HTMLInputElement) {
    const requested = Math.trunc(Number(input.value));
    if (input.value.trim() !== "" && Number.isFinite(requested))
      onPageChange(Math.min(pageCount, Math.max(1, requested)));
    input.value = String(pageNumber);
  }

  return (
    <div className="flex flex-wrap items-center gap-1 border-b border-ios-separator px-2 py-1.5">
      <button
        type="button"
        aria-label={isOutlineOpen ? messages["Hide Outline"] : messages["Show Outline"]}
        aria-pressed={isOutlineOpen}
        className={viewerIconButtonClassName}
        onClick={onToggleOutline}
      >
        <ListIcon strokeWidth={2.2} />
      </button>
      <button
        type="button"
        aria-label={messages["Previous Page"]}
        disabled={pageNumber <= 1}
        className={viewerIconButtonClassName}
        onClick={function previousPage() {
          onPageChange(pageNumber - 1);
        }}
      >
        <ChevronLeftIcon strokeWidth={2.4} />
      </button>
      <span className="flex items-center gap-1.5">
        <input
          key={pageNumber}
          type="text"
          inputMode="numeric"
          aria-label={messages["Page number"]}
          defaultValue={pageNumber}
          className="h-8 w-12 rounded-ios-xs bg-ios-fill text-center text-ios-subheadline text-ios-label tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/50"
          onBlur={function commitOnBlur(event) {
            commitPage(event.currentTarget);
          }}
          onKeyDown={function commitOnEnter(event) {
            if (event.key === "Enter") commitPage(event.currentTarget);
          }}
        />
        <Text as="span" className="text-ios-subheadline text-ios-secondary-label tabular-nums">
          {formatMessage(messages["of {count}"], { count: pageCount })}
        </Text>
      </span>
      <button
        type="button"
        aria-label={messages["Next Page"]}
        disabled={pageNumber >= pageCount}
        className={viewerIconButtonClassName}
        onClick={function nextPage() {
          onPageChange(pageNumber + 1);
        }}
      >
        <ChevronRightIcon strokeWidth={2.4} />
      </button>
      <span className="mx-auto flex items-center gap-1">
        <button
          type="button"
          aria-label={messages["Zoom Out"]}
          disabled={percent <= zoomPercentages[0]}
          className={viewerIconButtonClassName}
          onClick={function zoomOut() {
            onZoomChange(stepZoomPercent(scale, -1));
          }}
        >
          <span aria-hidden="true" className="text-ios-title3 leading-none">
            −
          </span>
        </button>
        <select
          aria-label={messages.Zoom}
          value={zoomValue}
          className="h-8 rounded-ios-xs bg-ios-fill px-2 text-ios-subheadline text-ios-label tabular-nums outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/50"
          onChange={function changeZoom(event) {
            const { value } = event.target;
            onZoomChange(value === "fit-width" || value === "fit-page" ? value : Number(value));
          }}
        >
          <option value="fit-width">
            {zoom === "fit-width"
              ? `${messages["Fit Width"]} (${percent}%)`
              : messages["Fit Width"]}
          </option>
          <option value="fit-page">
            {zoom === "fit-page" ? `${messages["Fit Page"]} (${percent}%)` : messages["Fit Page"]}
          </option>
          {presets.map(function renderPreset(preset) {
            return (
              <option key={preset} value={preset}>
                {`${preset}%`}
              </option>
            );
          })}
        </select>
        <button
          type="button"
          aria-label={messages["Zoom In"]}
          disabled={percent >= (zoomPercentages.at(-1) ?? 400)}
          className={viewerIconButtonClassName}
          onClick={function zoomIn() {
            onZoomChange(stepZoomPercent(scale, 1));
          }}
        >
          <PlusIcon strokeWidth={2.4} />
        </button>
      </span>
      <button
        type="button"
        aria-label={messages.Search}
        aria-pressed={isSearchOpen}
        aria-keyshortcuts="Control+F Meta+F"
        className={viewerIconButtonClassName}
        onClick={onToggleSearch}
      >
        <SearchIcon strokeWidth={2.4} />
      </button>
      <button
        type="button"
        aria-label={messages.Present}
        className={viewerIconButtonClassName}
        onClick={onPresent}
      >
        <PlayFillIcon />
      </button>
    </div>
  );
}
