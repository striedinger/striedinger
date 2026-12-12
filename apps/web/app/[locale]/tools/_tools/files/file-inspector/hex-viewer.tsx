"use client";
import type * as React from "react";
import type { KeyboardEvent, PointerEvent, SubmitEvent } from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useId, useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { FileInspectorMessageKey } from "./file-inspector-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { consumeResult } from "../../../../../../lib/consume-result";
import { getNumberFormat } from "../../../../../../lib/intl-cache";
import { ByteInspector } from "./byte-inspector";
import { formatBytesAs, parseHexPattern, parseOffset } from "./hex-format";
import { HexRow } from "./hex-row";
import { searchBlob } from "./search-file";

interface HexViewerProps {
  readonly file: File;
  readonly locale: string;
  readonly messages: ToolMessages<FileInspectorMessageKey>;
}

interface ByteWindow {
  readonly bytes: Readonly<Uint8Array>;
  readonly start: number;
}

interface Selection {
  readonly anchor: number;
  readonly focus: number;
}

type SearchStatus = "idle" | "searching" | "not-found" | "invalid-pattern" | "invalid-offset";

const bytesPerRow = 16;
const rowHeight = 24;
const pageRows = 16;
const maxScrollHeight = 8_000_000;
const copyLimit = 256 * 1024;

const fieldClassName =
  "h-9 min-w-0 flex-1 rounded-ios-md bg-ios-tertiary-fill px-3 font-mono text-ios-subheadline text-ios-label caret-ios-tint outline-none placeholder:text-ios-tertiary-label focus-visible:ring-2 focus-visible:ring-ios-tint/40";

export function HexViewer({ file, locale, messages }: HexViewerProps): React.JSX.Element | null {
  const viewportRef = useRef<HTMLDivElement>(null);
  const hintId = useId();
  const targetRowRef = useRef<number | null>(null);
  const searchIdRef = useRef(0);
  const [topRow, setTopRow] = useState(0);
  const [byteWindow, setByteWindow] = useState<ByteWindow | null>(null);
  const [selection, setSelection] = useState<Selection>({ anchor: 0, focus: 0 });
  const [inspectedBytes, setInspectedBytes] = useState(new Uint8Array());
  const [selectedBytes, setSelectedBytes] = useState<Uint8Array | null>(null);
  const [offsetInput, setOffsetInput] = useState("");
  const [query, setQuery] = useState("");
  const [searchMode, setSearchMode] = useState<"text" | "hex">("text");
  const [status, setStatus] = useState<SearchStatus>("idle");

  const totalRows = Math.max(1, Math.ceil(file.size / bytesPerRow));
  const shownRows = Math.min(pageRows, totalRows);
  const viewportHeight = shownRows * rowHeight;
  const lastTopRow = Math.max(0, totalRows - shownRows);
  const naturalHeight = totalRows * rowHeight;
  const scrollHeight = Math.min(naturalHeight, maxScrollHeight);
  const isScaled = naturalHeight > maxScrollHeight;
  const offsetDigits = Math.max(8, Math.max(0, file.size - 1).toString(16).length);
  const selectionStart = Math.min(selection.anchor, selection.focus);
  const selectionEnd = Math.max(selection.anchor, selection.focus);
  const selectionLength = selectionEnd - selectionStart + 1;

  useEffect(
    function readVisibleRows() {
      let isCurrent = true;
      const start = topRow * bytesPerRow;
      const end = Math.min(file.size, (topRow + pageRows) * bytesPerRow);
      void consumeResult(file.slice(start, end).arrayBuffer(), function storeRows(buffer) {
        if (isCurrent) setByteWindow({ start, bytes: new Uint8Array(buffer) });
      });
      return function cancelRead() {
        isCurrent = false;
      };
    },
    [file, topRow],
  );

  useEffect(
    function readInspectedBytes() {
      let isCurrent = true;
      void consumeResult(
        file.slice(selection.focus, selection.focus + 8).arrayBuffer(),
        function storeBytes(buffer) {
          if (isCurrent) setInspectedBytes(new Uint8Array(buffer));
        },
      );
      return function cancelRead() {
        isCurrent = false;
      };
    },
    [file, selection.focus],
  );

  useEffect(
    function readSelectedBytes() {
      let isCurrent = true;
      if (selectionEnd - selectionStart + 1 > copyLimit) {
        queueMicrotask(function clearSelectedBytes() {
          if (isCurrent) setSelectedBytes(null);
        });
      } else {
        void consumeResult(
          file.slice(selectionStart, selectionEnd + 1).arrayBuffer(),
          function storeBytes(buffer) {
            if (isCurrent) setSelectedBytes(new Uint8Array(buffer));
          },
        );
      }
      return function cancelRead() {
        isCurrent = false;
      };
    },
    [file, selectionStart, selectionEnd],
  );

  function rowForScrollTop(scrollTop: number) {
    const row = isScaled
      ? Math.round((scrollTop / Math.max(1, scrollHeight - viewportHeight)) * lastTopRow)
      : Math.floor(scrollTop / rowHeight);
    return Math.min(lastTopRow, Math.max(0, row));
  }

  function scrollToRow(row: number) {
    const clamped = Math.min(lastTopRow, Math.max(0, row));
    const viewport = viewportRef.current;
    targetRowRef.current = clamped;
    setTopRow(clamped);
    if (viewport) {
      viewport.scrollTop = isScaled
        ? (clamped / Math.max(1, lastTopRow)) * (scrollHeight - viewportHeight)
        : clamped * rowHeight;
    }
  }

  function revealOffset(offset: number) {
    const row = Math.floor(offset / bytesPerRow);
    if (row < topRow) scrollToRow(row);
    else if (row >= topRow + shownRows) scrollToRow(row - shownRows + 1);
  }

  function moveFocus(offset: number, extend: boolean) {
    const clamped = Math.min(Math.max(0, file.size - 1), Math.max(0, offset));
    setSelection(function updateSelection(current) {
      return { anchor: extend ? current.anchor : clamped, focus: clamped };
    });
    revealOffset(clamped);
  }

  function selectRange(start: number, end: number) {
    setSelection({ anchor: start, focus: end });
    scrollToRow(Math.floor(start / bytesPerRow) - 2);
  }

  function handleScroll() {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const row = rowForScrollTop(viewport.scrollTop);
    const target = targetRowRef.current;
    targetRowRef.current = null;
    if (target !== null && Math.abs(target - row) <= 1) return;
    setTopRow(row);
  }

  function handlePointerDown<EventType extends PointerEvent<HTMLDivElement>>(
    event: Readonly<EventType>,
  ) {
    const offset = offsetFromEvent(event);
    if (offset === null) return;
    setSelection(function updateSelection(current) {
      return { anchor: event.shiftKey ? current.anchor : offset, focus: offset };
    });
  }

  function handlePointerMove<EventType extends PointerEvent<HTMLDivElement>>(
    event: Readonly<EventType>,
  ) {
    if (event.buttons !== 1 || event.pointerType !== "mouse") return;
    const offset = offsetFromEvent(event);
    if (offset === null) return;
    setSelection(function extendSelection(current) {
      return current.focus === offset ? current : { anchor: current.anchor, focus: offset };
    });
  }

  function handleKeyDown<EventType extends KeyboardEvent<HTMLDivElement>>(
    event: Readonly<EventType>,
  ) {
    const steps: Partial<Record<string, number>> = {
      ArrowLeft: -1,
      ArrowRight: 1,
      ArrowUp: -bytesPerRow,
      ArrowDown: bytesPerRow,
      PageUp: -bytesPerRow * pageRows,
      PageDown: bytesPerRow * pageRows,
    };
    const step = steps[event.key];
    if (step !== undefined) {
      event.preventDefault();
      moveFocus(selection.focus + step, event.shiftKey);
      return;
    }
    if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      const rowStart = selection.focus - (selection.focus % bytesPerRow);
      const target =
        event.ctrlKey || event.metaKey
          ? event.key === "Home"
            ? 0
            : file.size - 1
          : event.key === "Home"
            ? rowStart
            : rowStart + bytesPerRow - 1;
      moveFocus(target, event.shiftKey);
    }
  }

  function goToOffset<EventType extends SubmitEvent<HTMLFormElement>>(event: Readonly<EventType>) {
    event.preventDefault();
    const offset = parseOffset(offsetInput);
    if (offset === null || offset >= file.size) {
      setStatus("invalid-offset");
      return;
    }
    setStatus("idle");
    setSelection({ anchor: offset, focus: offset });
    scrollToRow(Math.floor(offset / bytesPerRow) - 2);
  }

  async function findNext<EventType extends SubmitEvent<HTMLFormElement>>(
    event: Readonly<EventType>,
  ) {
    event.preventDefault();
    const needle = searchMode === "hex" ? parseHexPattern(query) : new TextEncoder().encode(query);
    if (!needle || needle.length === 0) {
      setStatus("invalid-pattern");
      return;
    }
    const searchId = searchIdRef.current + 1;
    searchIdRef.current = searchId;
    function isCancelled() {
      return searchIdRef.current !== searchId;
    }
    setStatus("searching");
    const from = selectionStart + 1;
    const found =
      (await searchBlob(file, needle, from, file.size, isCancelled)) ??
      (from > 0
        ? await searchBlob(
            file,
            needle,
            0,
            Math.min(file.size, from + needle.length - 1),
            isCancelled,
          )
        : null);
    if (isCancelled()) return;
    if (found === null) {
      setStatus("not-found");
      return;
    }
    setStatus("idle");
    selectRange(found, found + needle.length - 1);
  }

  const statusMessage = {
    idle: null,
    searching: messages["Searching…"],
    "not-found": messages["Not found"],
    "invalid-pattern": messages["Enter whole bytes of hex, such as 89 50 4E 47."],
    "invalid-offset": messages["Enter an offset in decimal or 0x hex."],
  }[status];

  if (file.size === 0) return null;

  return (
    <section aria-label={messages.Bytes} className="flex flex-col gap-3">
      <Text as="h2" className="px-5 text-ios-subheadline font-semibold text-ios-secondary-label">
        {messages.Bytes}
      </Text>
      <div className="grid gap-3 lg:grid-cols-2">
        <form className="flex items-center gap-2" onSubmit={goToOffset}>
          <input
            aria-label={messages["Go to Offset"]}
            placeholder={messages["Go to Offset"]}
            value={offsetInput}
            className={fieldClassName}
            autoComplete="off"
            spellCheck={false}
            onChange={function updateOffset(event: {
              readonly currentTarget: { readonly value: string };
            }) {
              setOffsetInput(event.currentTarget.value);
            }}
          />
          <button type="submit" className={iosChipButtonClassName}>
            {messages.Go}
          </button>
        </form>
        <form
          className="flex items-center gap-2"
          onSubmit={function submitSearch<EventType extends React.SubmitEvent<HTMLFormElement>>(
            event: Readonly<EventType>,
          ) {
            void findNext(event);
          }}
        >
          <IosSegmentedControl
            className="w-28 shrink-0"
            label={messages["Search for"]}
            value={searchMode}
            options={[
              { value: "text", label: messages.Text },
              { value: "hex", label: messages.Hex },
            ]}
            onChange={setSearchMode}
          />
          <input
            aria-label={messages.Find}
            placeholder={messages.Find}
            value={query}
            className={fieldClassName}
            autoComplete="off"
            spellCheck={false}
            onChange={function updateQuery(event: {
              readonly currentTarget: { readonly value: string };
            }) {
              setQuery(event.currentTarget.value);
            }}
          />
          <button type="submit" disabled={query === ""} className={iosChipButtonClassName}>
            {messages["Find Next"]}
          </button>
        </form>
      </div>
      <Text
        as="p"
        aria-live="polite"
        aria-atomic="true"
        className={cn(
          "min-h-4.5 px-5 text-ios-footnote",
          status === "searching" ? "text-ios-secondary-label" : "text-ios-red",
        )}
      >
        {statusMessage}
      </Text>
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_18rem]">
        <div className="flex min-w-0 flex-col gap-3">
          <div
            ref={viewportRef}
            className="overflow-auto overscroll-contain rounded-ios-xl bg-ios-grouped-cell font-mono text-ios-caption1 tabular-nums"
            style={{ height: viewportHeight + 16 }}
            onScroll={handleScroll}
          >
            <div style={{ height: Math.max(scrollHeight, viewportHeight) + 16 }}>
              <div
                role="grid"
                tabIndex={0}
                aria-label={messages["Hex viewer"]}
                aria-multiselectable="true"
                aria-describedby={hintId}
                className="sticky top-0 w-max py-2 outline-none select-none focus-visible:ring-2 focus-visible:ring-ios-tint/40 focus-visible:ring-inset"
                onKeyDown={handleKeyDown}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
              >
                <table>
                  <tbody>
                    {Array.from({ length: shownRows }, function renderRow(_, index) {
                      const row = topRow + index;
                      const rowStart = row * bytesPerRow;
                      const hasBytes =
                        byteWindow !== null &&
                        rowStart >= byteWindow.start &&
                        rowStart < byteWindow.start + byteWindow.bytes.length;
                      return (
                        <HexRow
                          key={row}
                          rowStart={rowStart}
                          length={Math.min(bytesPerRow, file.size - rowStart)}
                          bytes={
                            hasBytes
                              ? byteWindow.bytes.subarray(
                                  rowStart - byteWindow.start,
                                  rowStart - byteWindow.start + bytesPerRow,
                                )
                              : null
                          }
                          focus={selection.focus}
                          selectionStart={selectionStart}
                          selectionEnd={selectionEnd}
                          offsetDigits={offsetDigits}
                        />
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
          <Text as="p" id={hintId} className="px-1 text-ios-footnote text-ios-secondary-label">
            {messages["Use the arrow keys to move and Shift to select."]}
          </Text>
          <div className="flex flex-wrap items-center gap-2 px-1">
            <Text
              as="span"
              aria-live="polite"
              className="mr-auto text-ios-footnote text-ios-secondary-label"
            >
              {formatMessage(messages["{count} bytes selected"], {
                count: getNumberFormat(locale, {}).format(selectionLength),
              })}
            </Text>
            {selectedBytes ? (
              <>
                <ToolCopyButton
                  label={messages["Copy Hex"]}
                  copiedLabel={messages.Copied}
                  value={formatBytesAs(selectedBytes, "hex")}
                />
                <ToolCopyButton
                  label={messages["Copy C Array"]}
                  copiedLabel={messages.Copied}
                  value={formatBytesAs(selectedBytes, "c")}
                />
                <ToolCopyButton
                  label={messages["Copy Base64"]}
                  copiedLabel={messages.Copied}
                  value={formatBytesAs(selectedBytes, "base64")}
                />
              </>
            ) : (
              <Text as="span" className="text-ios-footnote text-ios-secondary-label">
                {messages["Select at most 256 KB to copy."]}
              </Text>
            )}
          </div>
        </div>
        <ByteInspector bytes={inspectedBytes} messages={messages} offset={selection.focus} />
      </div>
    </section>
  );
}

function offsetFromEvent<EventType extends PointerEvent<HTMLDivElement>>(
  event: Readonly<EventType>,
) {
  if (!(event.target instanceof Element)) return null;
  const cell = event.target.closest<HTMLElement>("[data-offset]");
  const value = cell?.dataset["offset"];
  return value === undefined ? null : Number(value);
}
