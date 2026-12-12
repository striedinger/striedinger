"use client";
import type * as React from "react";

import { DocIcon } from "@workspace/icons/doc-icon";
import { PhotoIcon } from "@workspace/icons/photo-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { AssemblyPage } from "../shared/assemble-pdf";
import type { MergeEntry } from "./merge-entry";
import type { PdfMergeMessageKey } from "./pdf-merge-messages";

import { iosFilledButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosFileDropZone } from "../../../../../../components/ios/ios-file-drop-zone";
import { IosFloatingActionBar } from "../../../../../../components/ios/ios-floating-action-bar";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { processBatch } from "../../../../../../lib/batch";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { formatBytes } from "../../../../../../lib/format-bytes";
import { buildImagesPdf } from "../images-to-pdf/build-images-pdf";
import { acceptedImageTypes, isSupportedImage, prepareImage } from "../images-to-pdf/prepare-image";
import { assemblePdf, createPdfBlob } from "../shared/assemble-pdf";
import { moveItem } from "../shared/move-item";
import { OrderedFileRow } from "../shared/ordered-file-row";
import { describePageRangeError } from "../shared/page-range-messages";
import { expandPageRanges, parsePageRanges } from "../shared/page-ranges";
import { isPdfFile, PdfPasswordError, readPdfBytes } from "../shared/read-pdf-bytes";
import { MergeEntryControls } from "./merge-entry-controls";
import { concatenatePageLists, interleavePageLists } from "./merge-order";

interface PdfMergeToolProps {
  readonly messages: ToolMessages<PdfMergeMessageKey>;
}

const acceptedFiles = `.pdf,application/pdf,${acceptedImageTypes}`;

async function countPdfPages(bytes: Readonly<Uint8Array>) {
  const { PDFDocument } = await import("pdf-lib");
  const document = await PDFDocument.load(bytes, {
    throwOnInvalidObject: false,
    updateMetadata: false,
  });
  return document.getPageCount();
}

export function PdfMergeTool({ messages }: PdfMergeToolProps): React.JSX.Element {
  const [entries, setEntries] = useState<MergeEntry[]>([]);
  const [mode, setMode] = useState<"merge" | "interleave">("merge");
  const [reverseSecond, setReverseSecond] = useState(false);
  const [fileName, setFileName] = useState("merged");
  const [draggedIndex, setDraggedIndex] = useState<number>();
  const [dropIndex, setDropIndex] = useState<number>();
  const [isMerging, setIsMerging] = useState(false);
  const [error, setError] = useState("");

  function updateEntry<ChangesType extends Partial<MergeEntry>>(
    id: string,
    changes: Readonly<ChangesType>,
  ) {
    setEntries(function applyChanges<Item extends MergeEntry>(current: readonly Readonly<Item>[]) {
      return current.map(function update<EntryType extends MergeEntry>(entry: Readonly<EntryType>) {
        return entry.id === id ? { ...entry, ...changes } : entry;
      });
    });
  }

  async function readEntry(id: string, file: File, password = "") {
    try {
      const bytes = await readPdfBytes(file, password);
      updateEntry(id, {
        state: { status: "ready", bytes, pageCount: await countPdfPages(bytes) },
      });
    } catch (cause) {
      updateEntry(id, {
        state:
          cause instanceof PdfPasswordError
            ? { status: "locked", incorrect: password !== "" }
            : { status: "error" },
      });
    }
  }

  function addFiles(files: readonly File[]) {
    const added = files.flatMap(function createEntry(file): MergeEntry[] {
      const isPdf = isPdfFile(file);
      if (!isPdf && !isSupportedImage(file)) return [];
      return [
        {
          file,
          id: crypto.randomUUID(),
          kind: isPdf ? "pdf" : "image",
          range: "",
          rangeError: "",
          state: isPdf
            ? { status: "reading" }
            : { status: "ready", bytes: undefined, pageCount: 1 },
        },
      ];
    });
    if (added.length === 0) return;
    setError("");
    setEntries(function append<Item extends MergeEntry>(current: readonly Readonly<Item>[]) {
      return [...current, ...added];
    });
    for (const entry of added) {
      if (entry.kind === "pdf") void readEntry(entry.id, entry.file);
    }
  }

  function getPageList<EntryType extends MergeEntry>(
    entry: Readonly<EntryType>,
    pageCount: number,
  ): number[] | undefined {
    if (entry.range.trim() === "") {
      return Array.from({ length: pageCount }, function pageAt(_, index) {
        return index + 1;
      });
    }
    const result = parsePageRanges(entry.range, pageCount);
    if (result.ok) return expandPageRanges(result.ranges);
    updateEntry(entry.id, {
      rangeError: describePageRangeError(result.error, pageCount, messages),
    });
    return undefined;
  }

  async function merge() {
    if (isMerging) return;
    const ready = entries.flatMap(function readyEntry<EntryType extends MergeEntry>(
      entry: Readonly<EntryType>,
    ) {
      const state: MergeEntry["state"] = entry.state;
      return state.status === "ready" ? [{ entry, state }] : [];
    });
    if (ready.length === 0) return;
    const pageLists: number[][] = [];
    for (const { entry, state } of ready) {
      const pages = getPageList(entry, state.pageCount);
      if (!pages) return;
      pageLists.push(pages);
    }
    setIsMerging(true);
    setError("");
    try {
      const sources = new Map<string, Uint8Array>();
      for await (const { entry, state } of processBatch(ready)) {
        if (state.bytes) {
          sources.set(entry.id, state.bytes);
          continue;
        }
        const image = await prepareImage(entry.file);
        sources.set(
          entry.id,
          await buildImagesPdf([image], {
            fit: "fit",
            margin: 0,
            orientation: "auto",
            pageSize: "fit",
          }),
        );
      }
      const order =
        mode === "interleave"
          ? interleavePageLists(pageLists, reverseSecond)
          : concatenatePageLists(pageLists);
      const pages = order.flatMap(function toAssemblyPage({
        fileIndex,
        pageNumber,
      }): AssemblyPage[] {
        const source = ready[fileIndex];
        return source ? [{ kind: "pdf", documentId: source.entry.id, pageNumber }] : [];
      });
      const firstPdf = ready.find(function isPdf({
        entry,
      }: {
        readonly entry: { readonly kind: string };
      }) {
        return entry.kind === "pdf";
      });
      const bytes = await assemblePdf(sources, pages, { metadataFrom: firstPdf?.entry.id });
      const baseName = fileName.trim().replace(/\.pdf$/iu, "") || "merged";
      downloadBlob(createPdfBlob(bytes), `${baseName}.pdf`);
    } catch {
      setError(messages["Something went wrong. Try again."]);
    } finally {
      setIsMerging(false);
    }
  }

  if (entries.length === 0) {
    return (
      <ToolFilePicker
        accept={acceptedFiles}
        icon={<DocIcon />}
        multiple
        labels={{
          choose: messages["Choose Files"],
          description:
            messages[
              "Drop PDFs or images here, or choose them. Drag rows or use the arrows to set the order."
            ],
          drop: messages["Drop files to add them"],
          note: messages["Your files stay on this device."],
          title: messages["Combine PDFs and images"],
        }}
        onFiles={addFiles}
      />
    );
  }

  const canMerge =
    !isMerging &&
    entries.some(function isReady<EntryType extends MergeEntry>(entry: Readonly<EntryType>) {
      return entry.state.status === "ready";
    });

  return (
    <div className="flex flex-col gap-6 pb-24">
      <IosListSection className="px-0" header={`${messages.Files} (${entries.length})`}>
        {entries.map(function renderEntry<EntryType extends MergeEntry>(
          entry: Readonly<EntryType>,
          index: number,
        ) {
          const pageCount = entry.state.status === "ready" ? entry.state.pageCount : undefined;
          const detail =
            entry.kind === "image"
              ? `${formatBytes(entry.file.size)} · ${messages.Image}`
              : pageCount === undefined
                ? formatBytes(entry.file.size)
                : `${formatBytes(entry.file.size)} · ${formatMessage(messages["Pages: {count}"], { count: pageCount })}`;
          return (
            <OrderedFileRow
              key={entry.id}
              detail={detail}
              isDropTarget={dropIndex === index && draggedIndex !== index}
              isFirst={index === 0}
              isLast={index === entries.length - 1}
              labels={{
                moveDown: messages["Move Down"],
                moveUp: messages["Move Up"],
                remove: messages.Remove,
              }}
              leading={
                <span
                  aria-hidden="true"
                  className={cn(
                    "flex size-9 items-center justify-center rounded-ios-md text-white [&_svg]:size-5",
                    entry.kind === "pdf" ? "bg-ios-red" : "bg-ios-blue",
                  )}
                >
                  {entry.kind === "pdf" ? <DocIcon /> : <PhotoIcon />}
                </span>
              }
              name={entry.file.name}
              position={index + 1}
              onDragStart={function startDrag() {
                setDraggedIndex(index);
              }}
              onDragTarget={function markTarget() {
                setDropIndex(index);
              }}
              onDrop={function dropHere() {
                if (draggedIndex !== undefined) setEntries(moveItem(entries, draggedIndex, index));
                setDraggedIndex(undefined);
                setDropIndex(undefined);
              }}
              onMove={function move(direction) {
                setEntries(moveItem(entries, index, index + direction));
              }}
              onRemove={function remove() {
                setEntries(
                  entries.filter(function keep<CandidateType extends MergeEntry>(
                    candidate: Readonly<CandidateType>,
                  ) {
                    return candidate.id !== entry.id;
                  }),
                );
              }}
            >
              <MergeEntryControls
                entry={entry}
                messages={messages}
                onRangeChange={function changeRange(range) {
                  updateEntry(entry.id, { range, rangeError: "" });
                }}
                onUnlock={function unlock(password) {
                  updateEntry(entry.id, { state: { status: "reading" } });
                  void readEntry(entry.id, entry.file, password);
                }}
              />
            </OrderedFileRow>
          );
        })}
      </IosListSection>
      <div className="flex justify-end">
        <ToolFileButton
          accept={acceptedFiles}
          label={messages["Add More"]}
          multiple
          onFiles={addFiles}
        />
      </div>
      <IosListSection
        className="px-0"
        header={messages.Options}
        footer={
          mode === "interleave"
            ? messages[
                "Interleave takes one page from each file in turn: A1, B1, A2, B2. For a duplex scan, add the fronts, then the backs, and reverse the backs if they were scanned last page first."
              ]
            : undefined
        }
      >
        <li className="px-4 py-2.5">
          <IosSegmentedControl
            label={messages.Mode}
            value={mode}
            options={[
              { value: "merge", label: messages.Merge },
              { value: "interleave", label: messages.Interleave },
            ]}
            onChange={setMode}
          />
        </li>
        {mode === "interleave" ? (
          <IosSwitchRow
            label={messages["Reverse the second file"]}
            checked={reverseSecond}
            onCheckedChange={setReverseSecond}
          />
        ) : null}
        <ToolTextInputRow label={messages["File name"]} value={fileName} onChange={setFileName} />
      </IosListSection>
      {error ? (
        <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
          {error}
        </Text>
      ) : null}
      <IosFileDropZone label={messages["Drop files to add them"]} onFiles={addFiles} />
      <IosFloatingActionBar>
        <button
          type="button"
          disabled={!canMerge}
          className={cn(iosFilledButtonClassName, "pointer-events-auto w-full max-w-sm")}
          onClick={function mergeFiles() {
            void merge();
          }}
        >
          {isMerging ? messages["Processing…"] : messages["Merge PDFs"]}
        </button>
      </IosFloatingActionBar>
    </div>
  );
}
