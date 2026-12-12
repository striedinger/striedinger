"use client";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type * as React from "react";
import type { KeyboardEvent, MouseEvent } from "react";

import { DocIcon } from "@workspace/icons/doc-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PdfOrganizeMessageKey } from "./pdf-organize-messages";

import {
  iosChipButtonClassName,
  iosFilledButtonClassName,
} from "../../../../../../components/ios/ios-button-styles";
import { IosFloatingActionBar } from "../../../../../../components/ios/ios-floating-action-bar";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { processBatch } from "../../../../../../lib/batch";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { addFileNameSuffix } from "../../../../../../lib/tools/file-names";
import { hasText } from "../../../../../../lib/values";
import { assemblePdf, createPdfBlob, type AssemblyPage } from "../shared/assemble-pdf";
import { describePageRangeError } from "../shared/page-range-messages";
import { PdfFileHeader } from "../shared/pdf-file-header";
import { getPdfOpenLabels, getPdfPickerLabels } from "../shared/pdf-open-messages";
import { PdfOpenStatus } from "../shared/pdf-open-status";
import { PdfPasswordSection } from "../shared/pdf-password-section";
import { openPdfjsDocument, renderPdfPage } from "../shared/pdfjs-document";
import { isPdfFile, PdfPasswordError, readPdfBytes } from "../shared/read-pdf-bytes";
import {
  destroyPdfDocument,
  destroyPdfDocumentWithOwner,
  forgetPdfDocumentOwner,
  usePdfjsDocument,
} from "../shared/use-pdfjs-document";
import { useUnlockedPdf } from "../shared/use-unlocked-pdf";
import {
  blankInkRatio,
  deletePages,
  duplicatePages,
  getParityIds,
  getRangeIds,
  getRangeStringIds,
  measureInkRatio,
  movePages,
  reversePages,
  rotatePages,
  shiftPages,
  type OrganizerPage,
} from "./organize-pages";
import { OrganizerPageTile } from "./organizer-page-tile";
import { OrganizerSelectionSection } from "./organizer-selection-section";

interface PdfOrganizeToolProps {
  readonly messages: ToolMessages<PdfOrganizeMessageKey>;
}

interface OrganizerSource {
  readonly bytes: Readonly<Uint8Array>;
  readonly document: PDFDocumentProxy;
}

interface AddedDocuments {
  readonly documents: PDFDocumentProxy[];
  readonly mainDocument: PDFDocumentProxy | undefined;
}

interface OrganizerState {
  readonly history: readonly (readonly OrganizerPage[])[];
  readonly mainDocument: PDFDocumentProxy;
  readonly pages: readonly OrganizerPage[];
  readonly sources: ReadonlyMap<string, OrganizerSource>;
}

const mainSourceId = "main";
const maximumUndoSteps = 50;
const defaultBlankSize = { height: 841.89, width: 595.28 };

function createId() {
  return crypto.randomUUID();
}

function createSourcePages(documentId: string, pageCount: number): OrganizerPage[] {
  return Array.from({ length: pageCount }, function createPage(_, index) {
    return {
      id: createId(),
      rotation: 0,
      source: { kind: "pdf", documentId, pageNumber: index + 1 },
    };
  });
}

function toAssemblyPage(page: OrganizerPage): AssemblyPage {
  return page.source.kind === "blank"
    ? { ...page.source, kind: "blank", ...rotatedSize(page.source, page.rotation) }
    : { ...page.source, rotation: page.rotation };
}

function rotatedSize(size: { readonly height: number; readonly width: number }, rotation: number) {
  return rotation % 180 === 0 ? size : { height: size.width, width: size.height };
}

export function PdfOrganizeTool({ messages }: PdfOrganizeToolProps): React.JSX.Element {
  const {
    file,
    setFile,
    pdf,
    unlock,
    failed,
    state,
    setState,
    undo,
    notice,
    setNotice,
    updatePages,
    selected,
    setSelected,
    selectPage,
    selectAll,
    setAnchorId,
    addedDocumentsRef,
  } = useOrganizerDocument();
  const [draggedId, setDraggedId] = useState<string>();
  const [dropTarget, setDropTarget] = useState<{
    readonly id: string;
    readonly side: "before" | "after";
  }>();
  const [pendingFile, setPendingFile] = useState<{
    readonly file: File;
    readonly incorrect: boolean;
  }>();
  const [isFindingBlankPages, setIsFindingBlankPages] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const pages = state?.pages ?? [];

  function selectFiles(files: readonly File[]) {
    const pdfFile = files.find(function findIsPdfFile(entryValue) {
      return isPdfFile(entryValue);
    });
    if (!pdfFile) return;
    setFile(pdfFile);
    setError("");
    setNotice("");
  }

  function deleteSelected() {
    updatePages(function remove(current) {
      return deletePages(current, selected);
    });
    setSelected(new Set());
  }

  function dropPages(targetId: string, side: "before" | "after") {
    const dragged = draggedId;
    setDraggedId(undefined);
    setDropTarget(undefined);
    if (!hasText(dragged)) return;
    const moving = selected.has(dragged) ? selected : new Set([dragged]);
    const targetIndex = pages.findIndex(function isTarget(page) {
      return page.id === targetId;
    });
    if (targetIndex === -1) return;
    updatePages(function move(current) {
      return movePages(current, moving, side === "before" ? targetIndex : targetIndex + 1);
    });
  }

  async function getPageSize(page: OrganizerPage | undefined) {
    if (!page || !state) return defaultBlankSize;
    if (page.source.kind === "blank") return rotatedSize(page.source, page.rotation);
    const source = state.sources.get(page.source.documentId);
    if (!source) return defaultBlankSize;
    const pdfPage = await source.document.getPage(page.source.pageNumber);
    const viewport = pdfPage.getViewport({
      scale: 1,
      rotation: (pdfPage.rotate + page.rotation) % 360,
    });
    return { height: viewport.height, width: viewport.width };
  }

  async function insertBlankPage() {
    const lastSelectedIndex = pages.findLastIndex(function isSelected(page) {
      return selected.has(page.id);
    });
    const insertAfter = lastSelectedIndex === -1 ? pages.length - 1 : lastSelectedIndex;
    const size = await getPageSize(pages[insertAfter] ?? pages[0]);
    const blankPage: OrganizerPage = {
      id: createId(),
      rotation: 0,
      source: { kind: "blank", height: size.height, width: size.width },
    };
    updatePages(function insert(current) {
      return [...current.slice(0, insertAfter + 1), blankPage, ...current.slice(insertAfter + 1)];
    });
    setSelected(new Set([blankPage.id]));
    setAnchorId(blankPage.id);
  }

  async function addPdf(addedFile: File, password = "") {
    if (!state) return;
    const targetDocument = state.mainDocument;
    try {
      const addedBytes = await readPdfBytes(addedFile, password);
      const document = await openPdfjsDocument(addedBytes);
      const added = addedDocumentsRef.current;
      if (added.mainDocument !== targetDocument) {
        destroyPdfDocument(document);
        return;
      }
      added.documents.push(document);
      destroyPdfDocumentWithOwner(added, document);
      const documentId = createId();
      setPendingFile(undefined);
      setState(function addSource<CurrentType extends OrganizerState>(
        current: Readonly<CurrentType> | undefined,
      ) {
        if (current?.mainDocument !== targetDocument) return current;
        const sources = new Map([
          ...current.sources,
          [documentId, { bytes: addedBytes, document }],
        ]);
        return {
          ...current,
          history: [...current.history.slice(-maximumUndoSteps + 1), current.pages],
          pages: [...current.pages, ...createSourcePages(documentId, document.numPages)],
          sources,
        };
      });
    } catch (cause) {
      if (cause instanceof PdfPasswordError) {
        setPendingFile({ file: addedFile, incorrect: password !== "" });
        return;
      }
      setPendingFile(undefined);
      setError(messages["This file could not be read."]);
    }
  }

  async function selectBlankPages() {
    if (!state || isFindingBlankPages) return;
    setIsFindingBlankPages(true);
    setNotice("");
    const blankIds = new Set<string>();
    try {
      for await (const page of processBatch(pages)) {
        if (page.source.kind === "blank") {
          blankIds.add(page.id);
          continue;
        }
        const source = state.sources.get(page.source.documentId);
        if (!source) continue;
        const pdfPage = await source.document.getPage(page.source.pageNumber);
        const canvas = await renderPdfPage(pdfPage, {
          scale: 96 / pdfPage.getViewport({ scale: 1 }).width,
        });
        const context = canvas.getContext("2d");
        const pixels = context?.getImageData(0, 0, canvas.width, canvas.height).data;
        canvas.width = 0;
        canvas.height = 0;
        pdfPage.cleanup();
        if (pixels && measureInkRatio(pixels) < blankInkRatio) blankIds.add(page.id);
      }
      setSelected(blankIds);
      if (blankIds.size === 0) setNotice(messages["No blank pages found."]);
    } catch {
      setError(messages["Something went wrong. Try again."]);
    } finally {
      setIsFindingBlankPages(false);
    }
  }

  async function save(onlySelected: boolean) {
    if (!state || !file || isSaving) return;
    const outputPages = onlySelected
      ? pages.filter(function isSelected(page) {
          return selected.has(page.id);
        })
      : pages;
    if (outputPages.length === 0) return;
    setIsSaving(true);
    setError("");
    try {
      const sourceBytes = new Map(
        [...state.sources].map(function toBytes([id, source]: readonly [
          string,
          { readonly bytes: Readonly<Uint8Array> },
        ]) {
          return [id, source.bytes] as const;
        }),
      );
      const saved = await assemblePdf(
        sourceBytes,
        outputPages.map(function mapToAssemblyPage(entryValue) {
          return toAssemblyPage(entryValue);
        }),
        {
          metadataFrom: mainSourceId,
        },
      );
      downloadBlob(
        createPdfBlob(saved),
        addFileNameSuffix(file.name, onlySelected ? "extract" : "organized"),
      );
    } catch {
      setError(messages["Something went wrong. Try again."]);
    } finally {
      setIsSaving(false);
    }
  }

  function handleShortcut<EventType extends KeyboardEvent<HTMLButtonElement>>(
    event: Readonly<EventType>,
  ) {
    const isCommand = event.metaKey || event.ctrlKey;
    if (isCommand && event.key.toLowerCase() === "z") {
      event.preventDefault();
      undo();
    } else if (isCommand && event.key.toLowerCase() === "a") {
      event.preventDefault();
      selectAll();
    } else if (
      (event.key === "Delete" || event.key === "Backspace") &&
      selected.size > 0 &&
      selected.size < pages.length
    ) {
      event.preventDefault();
      deleteSelected();
    }
  }

  function endDrag() {
    setDraggedId(undefined);
    setDropTarget(undefined);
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

  const hasSelection = selected.size > 0;
  const actions: Array<{
    readonly disabled: boolean;
    readonly label: string;
    readonly run: () => void;
  }> = [
    {
      disabled: !hasSelection,
      label: messages["Rotate Left"],
      run() {
        updatePages(function rotateLeft(current) {
          return rotatePages(current, selected, -90);
        });
      },
    },
    {
      disabled: !hasSelection,
      label: messages["Rotate Right"],
      run() {
        updatePages(function rotateRight(current) {
          return rotatePages(current, selected, 90);
        });
      },
    },
    {
      disabled: !hasSelection,
      label: messages["Move Earlier"],
      run() {
        updatePages(function moveEarlier(current) {
          return shiftPages(current, selected, -1);
        });
      },
    },
    {
      disabled: !hasSelection,
      label: messages["Move Later"],
      run() {
        updatePages(function moveLater(current) {
          return shiftPages(current, selected, 1);
        });
      },
    },
    {
      disabled: !hasSelection,
      label: messages.Duplicate,
      run() {
        updatePages(function duplicate(current) {
          return duplicatePages(current, selected, createId).pages;
        });
      },
    },
    {
      disabled: !hasSelection || selected.size === pages.length,
      label: messages.Delete,
      run: deleteSelected,
    },
    {
      disabled: pages.length < 2,
      label: messages["Reverse Order"],
      run() {
        updatePages(function reverse(current) {
          return reversePages(current, selected);
        });
      },
    },
    {
      disabled: !state,
      label: messages["Insert Blank Page"],
      run() {
        void insertBlankPage();
      },
    },
    {
      disabled: !state || state.history.length === 0,
      label: messages.Undo,
      run: undo,
    },
  ];

  return (
    <div className="flex flex-col gap-5 pb-24">
      <PdfFileHeader chooseLabel={messages["Choose Another"]} file={file} onFile={setFile} />
      <PdfOpenStatus
        failed={failed}
        labels={getPdfOpenLabels(messages)}
        pdf={pdf.status === "ready" && !state ? { status: "reading" } : pdf}
        onUnlock={unlock}
      />
      {state ? (
        <>
          <OrganizerSelectionSection
            isFindingBlankPages={isFindingBlankPages}
            messages={messages}
            notice={notice}
            onSelectAll={selectAll}
            onSelectBlankPages={function findBlankPages() {
              void selectBlankPages();
            }}
            onSelectNone={function selectNone() {
              setSelected(new Set());
            }}
            onSelectParity={function selectParity(parity) {
              setSelected(getParityIds(pages, parity));
            }}
            onSelectRanges={function selectRanges(input): string | undefined {
              const result = getRangeStringIds(pages, input);
              if (!result.ok) return describePageRangeError(result.error, pages.length, messages);
              setSelected(result.ids);
              return undefined;
            }}
          />
          <div
            role="toolbar"
            aria-label={messages["Page actions"]}
            className="flex flex-wrap items-center gap-2"
          >
            {actions.map(function renderAction(action) {
              return (
                <button
                  key={action.label}
                  type="button"
                  disabled={action.disabled}
                  className={iosChipButtonClassName}
                  onClick={action.run}
                >
                  {action.label}
                </button>
              );
            })}
            <ToolFileButton
              accept=".pdf,application/pdf"
              label={messages["Add PDF"]}
              onFiles={function addFiles(files) {
                const added = files.find(function findIsPdfFile(entryValue) {
                  return isPdfFile(entryValue);
                });
                if (added) void addPdf(added);
              }}
            />
          </div>
          {pendingFile ? (
            <PdfPasswordSection
              incorrect={pendingFile.incorrect}
              labels={{
                ...getPdfOpenLabels(messages),
                description: messages["This added PDF is encrypted. Enter its password to add it."],
              }}
              onUnlock={function unlockAddedPdf(password) {
                void addPdf(pendingFile.file, password);
              }}
            />
          ) : null}
          <div className="flex items-center justify-between gap-3 px-1">
            <Text as="p" className="text-ios-footnote text-ios-secondary-label">
              {
                messages[
                  "Tap pages to select them. Shift-click selects a range. Drag pages, or use Move Earlier and Move Later, to reorder."
                ]
              }
            </Text>
            <Text
              as="span"
              aria-live="polite"
              className="shrink-0 text-ios-footnote font-semibold text-ios-label tabular-nums"
            >
              {formatMessage(messages["{count} selected"], { count: selected.size })}
            </Text>
          </div>
          <ul
            aria-label={file.name}
            className="m-0 grid list-none grid-cols-3 gap-2 p-0 sm:grid-cols-4 lg:grid-cols-6"
          >
            {pages.map(function renderPage(page, index) {
              const source =
                page.source.kind === "pdf" ? state.sources.get(page.source.documentId) : undefined;
              return (
                <OrganizerPageTile
                  key={page.id}
                  document={source?.document}
                  dropSide={dropTarget?.id === page.id ? dropTarget.side : undefined}
                  label={
                    page.source.kind === "blank"
                      ? `${formatMessage(messages["Page {number}"], { number: index + 1 })}, ${messages["Blank page"]}`
                      : formatMessage(messages["Page {number}"], { number: index + 1 })
                  }
                  page={page}
                  position={index + 1}
                  selected={selected.has(page.id)}
                  onDragOverSide={function showDropSide(side) {
                    if (
                      hasText(draggedId) &&
                      (dropTarget?.id !== page.id || dropTarget.side !== side)
                    ) {
                      setDropTarget({ id: page.id, side });
                    }
                  }}
                  onDragEnd={endDrag}
                  onKeyDown={handleShortcut}
                  onDragStart={function startDrag() {
                    setDraggedId(page.id);
                  }}
                  onDrop={function dropOnPage(side) {
                    dropPages(page.id, side);
                  }}
                  onSelect={function selectThisPage<
                    EventType extends React.MouseEvent<HTMLButtonElement>,
                  >(event: Readonly<EventType>) {
                    selectPage(page, event);
                  }}
                />
              );
            })}
          </ul>
        </>
      ) : null}
      {error ? (
        <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
          {error}
        </Text>
      ) : null}
      <IosFloatingActionBar className="gap-3">
        {hasSelection ? (
          <button
            type="button"
            disabled={isSaving}
            className={cn(
              iosFilledButtonClassName,
              "pointer-events-auto flex-1 bg-ios-grouped-cell text-ios-tint sm:max-w-56",
            )}
            onClick={function extractSelected() {
              void save(true);
            }}
          >
            {messages["Extract Selected"]}
          </button>
        ) : null}
        <button
          type="button"
          disabled={!state || isSaving || pages.length === 0}
          className={cn(iosFilledButtonClassName, "pointer-events-auto flex-1 sm:max-w-56")}
          onClick={function saveAll() {
            void save(false);
          }}
        >
          {isSaving ? messages["Processing…"] : messages["Save PDF"]}
        </button>
      </IosFloatingActionBar>
    </div>
  );
}

function useOrganizerDocument() {
  const [file, setFile] = useState<File>();
  const { pdf, unlock } = useUnlockedPdf(file);
  const bytes = pdf.status === "ready" ? pdf.bytes : undefined;
  const { document: mainDocument, failed } = usePdfjsDocument(bytes);
  const [state, setState] = useState<OrganizerState>();
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [anchorId, setAnchorId] = useState<string>();
  const addedDocumentsRef = useRef<AddedDocuments>({ documents: [], mainDocument: undefined });

  if (mainDocument && bytes && state?.mainDocument !== mainDocument) {
    setState({
      history: [],
      mainDocument,
      pages: createSourcePages(mainSourceId, mainDocument.numPages),
      sources: new Map([[mainSourceId, { bytes, document: mainDocument }]]),
    });
    setSelected(new Set());
    setAnchorId(undefined);
  }

  useEffect(
    function destroyDocumentsAddedToReplacedPdf() {
      const added = addedDocumentsRef.current;
      if (added.mainDocument === mainDocument) return;
      forgetPdfDocumentOwner(added);
      for (const document of added.documents) destroyPdfDocument(document);
      addedDocumentsRef.current = { documents: [], mainDocument };
    },
    [mainDocument],
  );

  const [notice, setNotice] = useState("");
  const pages = state?.pages ?? [];
  function selectPage<EventType extends MouseEvent<HTMLButtonElement>>(
    page: OrganizerPage,
    event: Readonly<EventType>,
  ) {
    if (event.shiftKey && hasText(anchorId)) {
      setSelected(getRangeIds(pages, anchorId, page.id));
      return;
    }
    setSelected(function toggle(current) {
      const next = new Set(current);
      if (next.has(page.id)) next.delete(page.id);
      else next.add(page.id);
      return next;
    });
    setAnchorId(page.id);
  }

  function selectAll() {
    setSelected(
      new Set(
        pages.map(function getId(page) {
          return page.id;
        }),
      ),
    );
  }

  function updatePages(update: (current: readonly OrganizerPage[]) => OrganizerPage[]) {
    setState(function applyUpdate<CurrentType extends OrganizerState>(
      current: Readonly<CurrentType> | undefined,
    ) {
      if (!current) return current;
      return {
        ...current,
        history: [...current.history.slice(-maximumUndoSteps + 1), current.pages],
        pages: update(current.pages),
      };
    });
    setNotice("");
  }

  function undo() {
    setState(function restorePrevious<CurrentType extends OrganizerState>(
      current: Readonly<CurrentType> | undefined,
    ) {
      const previous = current?.history.at(-1);
      if (!current || !previous) return current;
      return { ...current, history: current.history.slice(0, -1), pages: previous };
    });
  }

  return {
    file,
    setFile,
    pdf,
    unlock,
    failed,
    state,
    setState,
    undo,
    notice,
    setNotice,
    updatePages,
    selected,
    setSelected,
    selectPage,
    selectAll,
    setAnchorId,
    addedDocumentsRef,
  };
}
