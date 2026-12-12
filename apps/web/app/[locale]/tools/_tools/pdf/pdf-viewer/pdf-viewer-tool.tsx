"use client";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type * as React from "react";

import { DocIcon } from "@workspace/icons/doc-icon";
import { Text } from "@workspace/ui/components/text";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PdfViewerMessageKey } from "./pdf-viewer-messages";
import type { OutlineEntry } from "./read-outline";
import type { PageText } from "./search-text";
import type { PageHighlight } from "./viewer-page";

import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { PdfFileHeader } from "../shared/pdf-file-header";
import { getPdfOpenLabels, getPdfPickerLabels } from "../shared/pdf-open-messages";
import { PdfOpenStatus } from "../shared/pdf-open-status";
import { isPdfFile } from "../shared/read-pdf-bytes";
import { usePdfjsDocument } from "../shared/use-pdfjs-document";
import { useUnlockedPdf } from "../shared/use-unlocked-pdf";
import { PresentationMode } from "./presentation-mode";
import { readOutline } from "./read-outline";
import { readPageBoxes, readPageTexts } from "./read-viewer-pages";
import { findTextMatches, getMatchRectangles } from "./search-text";
import {
  findPageIndexAt,
  getPageSize,
  getVisiblePageRange,
  layoutPages,
  resolveZoomScale,
  toPixelRectangle,
  type ViewerPageBox,
  type ZoomMode,
} from "./viewer-geometry";
import { ViewerOutlineList } from "./viewer-outline-list";
import { ViewerPage } from "./viewer-page";
import { ViewerSearchBar } from "./viewer-search-bar";
import { ViewerToolbar } from "./viewer-toolbar";

interface PdfViewerToolProps {
  readonly messages: ToolMessages<PdfViewerMessageKey>;
}

const pageGap = 16;
const sidePadding = 16;
const maximumHighlightsPerPage = 300;

export function PdfViewerTool({ messages }: PdfViewerToolProps): React.JSX.Element {
  const [file, setFile] = useState<File>();
  const { pdf, unlock } = useUnlockedPdf(file);
  const bytes = pdf.status === "ready" ? pdf.bytes : undefined;
  const { document, failed } = usePdfjsDocument(bytes);
  const [pageBoxes, setPageBoxes] = useState<{
    readonly boxes: readonly ViewerPageBox[];
    readonly document: PDFDocumentProxy;
  }>();
  const [zoom, setZoom] = useState<ZoomMode>("fit-width");
  const [viewportSize, setViewportSize] = useState({ height: 0, width: 0 });
  const [scrollTop, setScrollTop] = useState(0);
  const [isOutlineOpen, setIsOutlineOpen] = useState(false);
  const [outline, setOutline] = useState<{
    readonly document: PDFDocumentProxy;
    readonly entries: readonly OutlineEntry[];
  }>();
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [query, setQuery] = useState("");
  const debouncedQuery = useDebouncedValue(query, 200);
  const [textIndex, setTextIndex] = useState<{
    readonly document: PDFDocumentProxy;
    readonly pages?: readonly PageText[];
    readonly progress: number;
  }>();
  const [matchIndex, setMatchIndex] = useState(0);
  const [presentingFrom, setPresentingFrom] = useState<number>();
  const scrollRef = useRef<HTMLDivElement>(null);
  const zoomAnchorRef = useRef<{ readonly fraction: number; readonly pageIndex: number }>(
    undefined,
  );
  const indexedDocumentRef = useRef<PDFDocumentProxy>(undefined);

  const boxes = pageBoxes && pageBoxes.document === document ? pageBoxes.boxes : undefined;
  const isReady = Boolean(document && boxes);

  useEffect(
    function loadPageBoxes(): (() => void) | undefined {
      if (!document) return undefined;
      const controller = new AbortController();
      async function load<OpenedDocumentType extends PDFDocumentProxy>(
        openedDocument: Readonly<OpenedDocumentType>,
      ) {
        const loaded = await readPageBoxes(openedDocument, controller.signal);
        setPageBoxes({ boxes: loaded, document: openedDocument });
      }
      load(document).catch(function ignoreCanceledLoad() {});
      return function cancelLoad() {
        controller.abort();
      };
    },
    [document],
  );

  useEffect(
    function trackViewportSize(): (() => void) | undefined {
      const container = scrollRef.current;
      if (!isReady || !container) return undefined;
      const observer = new ResizeObserver(function measure() {
        setViewportSize({ height: container.clientHeight, width: container.clientWidth });
      });
      observer.observe(container);
      return function stopTracking() {
        observer.disconnect();
      };
    },
    [isReady],
  );

  useEffect(
    function loadOutline(): (() => void) | undefined {
      if (!document || !isOutlineOpen) return undefined;
      let cancelled = false;
      async function load<OpenedDocumentType extends PDFDocumentProxy>(
        openedDocument: Readonly<OpenedDocumentType>,
      ) {
        const entries = await readOutline(openedDocument).catch(function noOutline() {
          return [];
        });
        if (!cancelled) setOutline({ document: openedDocument, entries });
      }
      void load(document);
      return function cancelLoad() {
        cancelled = true;
      };
    },
    [document, isOutlineOpen],
  );

  useEffect(
    function indexText(): (() => void) | undefined {
      if (!document || !isSearchOpen || indexedDocumentRef.current === document) return undefined;
      const controller = new AbortController();
      async function index<OpenedDocumentType extends PDFDocumentProxy>(
        openedDocument: Readonly<OpenedDocumentType>,
      ) {
        const pages = await readPageTexts(
          openedDocument,
          function reportPage(pageNumber) {
            setTextIndex({ document: openedDocument, progress: pageNumber });
          },
          controller.signal,
        );
        indexedDocumentRef.current = openedDocument;
        setTextIndex({ document: openedDocument, pages, progress: openedDocument.numPages });
      }
      index(document).catch(function ignoreCanceledIndex() {});
      return function cancelIndex() {
        controller.abort();
      };
    },
    [document, isSearchOpen],
  );

  useEffect(
    function openSearchWithShortcut(): (() => void) | undefined {
      if (!isReady) return undefined;
      function handleKey<EventType extends KeyboardEvent>(event: Readonly<EventType>) {
        if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "f") {
          event.preventDefault();
          setIsSearchOpen(true);
        }
      }
      window.addEventListener("keydown", handleKey);
      return function stopListening() {
        window.removeEventListener("keydown", handleKey);
      };
    },
    [isReady],
  );

  const sizes =
    boxes?.map(function mapGetPageSize(entryValue) {
      return getPageSize(entryValue);
    }) ?? [];
  const referenceSize = sizes[0] ?? { height: 792, width: 612 };
  const scale = resolveZoomScale(zoom, referenceSize, {
    height: Math.max(1, viewportSize.height - 2 * pageGap),
    width: Math.max(1, viewportSize.width - 2 * sidePadding),
  });
  const layout = layoutPages(sizes, scale, pageGap);

  useLayoutEffect(
    function keepPositionAfterZoom() {
      const anchor = zoomAnchorRef.current;
      const container = scrollRef.current;
      if (!anchor || !container) return;
      zoomAnchorRef.current = undefined;
      const top = layout.tops[anchor.pageIndex] ?? 0;
      container.scrollTop = top + anchor.fraction * (layout.heights[anchor.pageIndex] ?? 0);
    },
    [layout],
  );

  function selectFiles(files: readonly File[]) {
    const pdfFile = files.find(function findIsPdfFile(entryValue) {
      return isPdfFile(entryValue);
    });
    if (!pdfFile) return;
    setFile(pdfFile);
    setScrollTop(0);
    setQuery("");
    setMatchIndex(0);
  }

  if (!file) {
    return (
      <ToolFilePicker
        accept=".pdf,application/pdf"
        icon={<DocIcon />}
        labels={getPdfPickerLabels(messages)}
        onFiles={selectFiles}
      />
    );
  }

  const pageCount = boxes?.length ?? 0;
  const currentPageIndex = findPageIndexAt(layout.tops, scrollTop + viewportSize.height / 3);
  const currentPage = Math.min(pageCount, currentPageIndex + 1);
  const visible = getVisiblePageRange(
    layout,
    scrollTop - viewportSize.height,
    scrollTop + viewportSize.height * 2,
  );

  const indexedPages = textIndex?.document === document ? textIndex?.pages : undefined;
  const matches = isSearchOpen && indexedPages ? findTextMatches(indexedPages, debouncedQuery) : [];
  const currentMatchIndex = matches.length > 0 ? matchIndex % matches.length : 0;
  const currentMatch = matches[currentMatchIndex];

  function getHighlights(pageIndex: number): PageHighlight[] {
    const box = boxes?.[pageIndex];
    const pageText = indexedPages?.[pageIndex];
    if (!box || !pageText) return [];
    return matches
      .filter(function isOnPage(match) {
        return match.pageIndex === pageIndex;
      })
      .slice(0, maximumHighlightsPerPage)
      .flatMap(function toHighlights(match) {
        return getMatchRectangles(pageText, match).map(function toHighlight(
          rectangle: readonly [number, number, number, number],
          part,
        ) {
          return {
            current: match === currentMatch,
            id: `${match.start}-${part}`,
            rectangle: toPixelRectangle(rectangle, box, scale),
          };
        });
      });
  }

  function scrollToPage(pageNumber: number) {
    const top = layout.tops[pageNumber - 1];
    if (top !== undefined) scrollRef.current?.scrollTo({ top: top - pageGap / 2 });
  }

  function changeZoom(nextZoom: ZoomMode) {
    const pageIndex = findPageIndexAt(layout.tops, scrollTop);
    const height = layout.heights[pageIndex] ?? 1;
    zoomAnchorRef.current = {
      fraction: Math.max(0, (scrollTop - (layout.tops[pageIndex] ?? 0)) / height),
      pageIndex,
    };
    setZoom(nextZoom);
  }

  function revealMatch(index: number) {
    const match = matches[index];
    const box = match ? boxes?.[match.pageIndex] : undefined;
    const pageText = match ? indexedPages?.[match.pageIndex] : undefined;
    const container = scrollRef.current;
    if (!match || !box || !pageText || !container) return;
    const [first] = getMatchRectangles(pageText, match);
    const pageTop = layout.tops[match.pageIndex] ?? 0;
    if (!first) {
      container.scrollTo({ top: pageTop });
      return;
    }
    const rectangle = toPixelRectangle(first, box, scale);
    const pageLeft =
      (Math.max(layout.maximumWidth + 2 * sidePadding, viewportSize.width) -
        (sizes[match.pageIndex]?.width ?? 0) * scale) /
      2;
    container.scrollTo({
      left: Math.max(0, pageLeft + rectangle.x - viewportSize.width / 2),
      top: Math.max(0, pageTop + rectangle.y - viewportSize.height / 3),
    });
  }

  function stepMatch(step: 1 | -1) {
    if (matches.length === 0) return;
    const next = (currentMatchIndex + step + matches.length) % matches.length;
    setMatchIndex(next);
    revealMatch(next);
  }

  let searchStatus = "";
  if (isSearchOpen && debouncedQuery.trim() !== "") {
    if (!indexedPages) {
      searchStatus = formatMessage(messages["Indexing page {current} of {total}…"], {
        current: textIndex && textIndex.document === document ? textIndex.progress : 0,
        total: pageCount,
      });
    } else if (matches.length === 0) {
      searchStatus = messages["No matches"];
    } else {
      searchStatus = formatMessage(messages["{current} of {total}"], {
        current: currentMatchIndex + 1,
        total: matches.length,
      });
    }
  }

  const outlineEntries = outline?.document === document ? outline?.entries : undefined;
  const contentWidth = Math.max(layout.maximumWidth + 2 * sidePadding, viewportSize.width);

  return (
    <div className="flex flex-col gap-4">
      <PdfFileHeader
        chooseLabel={messages["Choose Another"]}
        file={file}
        onFile={function replaceFile(nextFile) {
          selectFiles([nextFile]);
        }}
      />
      <PdfOpenStatus
        failed={failed}
        labels={getPdfOpenLabels(messages)}
        pdf={pdf.status === "ready" && !isReady ? { status: "reading" } : pdf}
        onUnlock={unlock}
      />
      {document && boxes ? (
        <section
          aria-label={file.name}
          className="flex h-[calc(100dvh-12rem)] min-h-96 flex-col overflow-hidden rounded-ios-lg bg-ios-grouped-cell shadow-ios-panel"
        >
          <ViewerToolbar
            isOutlineOpen={isOutlineOpen}
            isSearchOpen={isSearchOpen}
            messages={messages}
            pageCount={pageCount}
            pageNumber={currentPage}
            scale={scale}
            zoom={zoom}
            onPageChange={scrollToPage}
            onPresent={function present() {
              setPresentingFrom(currentPage);
            }}
            onToggleOutline={function toggleOutline() {
              setIsOutlineOpen(!isOutlineOpen);
            }}
            onToggleSearch={function toggleSearch() {
              setIsSearchOpen(!isSearchOpen);
            }}
            onZoomChange={changeZoom}
          />
          {isSearchOpen ? (
            <ViewerSearchBar
              matchCount={matches.length}
              messages={messages}
              query={query}
              status={searchStatus}
              onClose={function closeSearch() {
                setIsSearchOpen(false);
                scrollRef.current?.focus();
              }}
              onQueryChange={function changeQuery(nextQuery) {
                setQuery(nextQuery);
                setMatchIndex(0);
              }}
              onStep={stepMatch}
            />
          ) : null}
          <div className="relative flex min-h-0 flex-1">
            {isOutlineOpen ? (
              <nav
                aria-label={messages.Outline}
                className="absolute inset-y-0 left-0 z-10 w-72 max-w-[85%] shrink-0 overflow-y-auto border-r border-ios-separator bg-ios-grouped-cell p-2 shadow-ios-panel sm:static sm:shadow-none"
              >
                {outlineEntries && outlineEntries.length > 0 ? (
                  <ViewerOutlineList
                    currentPage={currentPage}
                    entries={outlineEntries}
                    onNavigate={scrollToPage}
                  />
                ) : (
                  <Text className="p-2 text-ios-footnote text-ios-secondary-label">
                    {outlineEntries
                      ? messages["This PDF has no outline."]
                      : messages["Opening PDF…"]}
                  </Text>
                )}
              </nav>
            ) : null}
            <section
              ref={scrollRef}

              aria-label={formatMessage(messages["Page {number} of {count}"], {
                count: pageCount,
                number: currentPage,
              })}

              className="relative min-w-0 flex-1 overflow-auto bg-ios-secondary-background outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 focus-visible:ring-inset"
              onScroll={function trackScroll<EventType extends React.UIEvent<HTMLElement>>(
                event: Readonly<EventType>,
              ) {
                setScrollTop(event.currentTarget.scrollTop);
              }}
            >
              <div className="relative" style={{ height: layout.totalHeight, width: contentWidth }}>
                {viewportSize.width > 0
                  ? sizes.slice(visible.first, visible.last + 1).map(function renderPage(
                      size: { readonly height: number; readonly width: number },
                      offset,
                    ) {
                      const pageIndex = visible.first + offset;
                      return (
                        <ViewerPage
                          key={pageIndex}
                          document={document}
                          height={layout.heights[pageIndex] ?? 0}
                          highlights={getHighlights(pageIndex)}
                          label={formatMessage(messages["Page {number}"], {
                            number: pageIndex + 1,
                          })}
                          pageNumber={pageIndex + 1}
                          scale={scale}
                          top={layout.tops[pageIndex] ?? 0}
                          width={Math.round(size.width * scale)}
                        />
                      );
                    })
                  : null}
              </div>
            </section>
          </div>
        </section>
      ) : null}
      {document && boxes && presentingFrom !== undefined ? (
        <PresentationMode
          boxes={boxes}
          document={document}
          exitLabel={messages["Exit Presentation"]}
          hint={
            messages[
              "Presenting. Use the arrow keys or Space to move, B for a black screen, W for a white screen, and Escape to exit."
            ]
          }
          startPage={presentingFrom}
          onExit={function exitPresentation(pageNumber) {
            setPresentingFrom(undefined);
            scrollToPage(pageNumber);
          }}
        />
      ) : null}
    </div>
  );
}
