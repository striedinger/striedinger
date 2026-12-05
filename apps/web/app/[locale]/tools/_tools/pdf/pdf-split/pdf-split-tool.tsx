"use client";

/* oxlint-disable no-await-in-loop -- Parts are built one at a time to bound memory. */

import type { PDFDocumentProxy } from "pdfjs-dist";

import { DocIcon } from "@workspace/icons/doc-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PdfSplitMessageKey } from "./pdf-split-messages";
import type { PageWeight, SplitPart } from "./split-plan";

import { iosFilledButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosFloatingActionBar } from "../../../../../../components/ios/ios-floating-action-bar";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { createZip } from "../../../../../../lib/tools/create-zip";
import { getBaseName } from "../../../../../../lib/tools/file-names";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { assemblePdf, createPdfBlob } from "../shared/assemble-pdf";
import { describePageRangeError } from "../shared/page-range-messages";
import { formatPageRanges } from "../shared/page-ranges";
import { PdfFileHeader } from "../shared/pdf-file-header";
import { getPdfOpenLabels, getPdfPickerLabels } from "../shared/pdf-open-messages";
import { PdfOpenStatus } from "../shared/pdf-open-status";
import { isPdfFile } from "../shared/read-pdf-bytes";
import { usePdfjsDocument } from "../shared/use-pdfjs-document";
import { useUnlockedPdf } from "../shared/use-unlocked-pdf";
import { measurePageWeights } from "./measure-page-weights";
import { readBookmarkStarts } from "./read-bookmark-starts";
import { SplitPartRow } from "./split-part-row";
import { splitAtStarts, splitByRanges, splitBySize, splitEvery } from "./split-plan";

interface PdfSplitToolProps {
  messages: ToolMessages<PdfSplitMessageKey>;
}

type SplitMethod = "ranges" | "every-page" | "every-n" | "size" | "bookmarks";

const maximumPreviewParts = 200;

function sanitizeFileName(name: string) {
  return name
    .replaceAll(/[\p{Cc}\\/:*?"<>|]+/gu, " ")
    .trim()
    .slice(0, 80);
}

export function PdfSplitTool({ messages }: PdfSplitToolProps) {
  const [file, setFile] = useState<File>();
  const { pdf, unlock } = useUnlockedPdf(file);
  const bytes = pdf.status === "ready" ? pdf.bytes : undefined;
  const { document, failed } = usePdfjsDocument(bytes);
  const [method, setMethod] = useState<SplitMethod>("ranges");
  const [rangeInput, setRangeInput] = useState("");
  const [pagesPerFile, setPagesPerFile] = useState(2);
  const [maximumMegabytes, setMaximumMegabytes] = useState(5);
  const [bookmarks, setBookmarks] = useState<{
    document: PDFDocumentProxy;
    starts: Array<{ pageNumber: number; title: string }>;
  }>();
  const [weights, setWeights] = useState<{ bytes: Uint8Array; weights: PageWeight[] }>();
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const debouncedRanges = useDebouncedValue(rangeInput, 200);

  useEffect(
    function loadBookmarks() {
      if (!document || method !== "bookmarks") return;
      let cancelled = false;
      async function load(openedDocument: PDFDocumentProxy) {
        const starts = await readBookmarkStarts(openedDocument);
        if (!cancelled) setBookmarks({ document: openedDocument, starts });
      }
      void load(document);
      return function cancelLoad() {
        cancelled = true;
      };
    },
    [document, method],
  );

  useEffect(
    function loadPageWeights() {
      if (!bytes || method !== "size") return;
      let cancelled = false;
      async function measure(source: Uint8Array) {
        try {
          const measured = await measurePageWeights(source);
          if (!cancelled) setWeights({ bytes: source, weights: measured });
        } catch {
          if (!cancelled) setWeights({ bytes: source, weights: [] });
        }
      }
      void measure(bytes);
      return function cancelMeasure() {
        cancelled = true;
      };
    },
    [bytes, method],
  );

  function selectFiles(files: File[]) {
    const pdfFile = files.find(isPdfFile);
    if (!pdfFile) return;
    setFile(pdfFile);
    setError("");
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

  const pageCount = document?.numPages ?? 0;
  let parts: SplitPart[] = [];
  let planMessage = "";
  let planIsError = false;
  if (document) {
    if (method === "every-page") parts = splitEvery(pageCount, 1);
    else if (method === "every-n") parts = splitEvery(pageCount, pagesPerFile || 1);
    else if (method === "ranges") {
      const result = splitByRanges(debouncedRanges, pageCount);
      if (result.ok) parts = result.parts;
      else if (debouncedRanges.trim() !== "") {
        planMessage = describePageRangeError(result.error, pageCount, messages);
        planIsError = true;
      }
    } else if (method === "bookmarks") {
      const starts = bookmarks?.document === document ? bookmarks.starts : undefined;
      if (starts?.length === 0) planMessage = messages["This PDF has no bookmarks."];
      else if (starts) parts = splitAtStarts(pageCount, starts);
    } else if (weights && weights.bytes === bytes) {
      parts = splitBySize(weights.weights, Math.max(0.1, maximumMegabytes || 0) * 1_000_000);
      planMessage =
        messages["Sizes are estimates. Each file keeps the fonts and images its pages need."];
    } else {
      planMessage = messages["Measuring pages…"];
    }
  }

  const baseName = getBaseName(file.name);

  function partFileName(part: SplitPart, index: number) {
    const title = part.title ? sanitizeFileName(part.title) : "";
    const number = String(index + 1).padStart(String(parts.length).length, "0");
    return title ? `${number} ${title}.pdf` : `${baseName}-${number}.pdf`;
  }

  async function buildPart(part: SplitPart) {
    if (!bytes) throw new Error("The PDF is not open.");
    return assemblePdf(
      new Map([["source", bytes]]),
      part.pages.map(function toAssemblyPage(pageNumber) {
        return { kind: "pdf", documentId: "source", pageNumber } as const;
      }),
      { metadataFrom: "source" },
    );
  }

  async function run(task: () => Promise<void>) {
    if (isSaving) return;
    setIsSaving(true);
    setError("");
    try {
      await task();
    } catch {
      setError(messages["Something went wrong. Try again."]);
    } finally {
      setIsSaving(false);
    }
  }

  function saveAll() {
    void run(async function zipParts() {
      if (parts.length === 1 && parts[0]) {
        downloadBlob(createPdfBlob(await buildPart(parts[0])), partFileName(parts[0], 0));
        return;
      }
      const entries: Array<{ data: Uint8Array; name: string }> = [];
      for (const [index, part] of parts.entries()) {
        entries.push({ data: await buildPart(part), name: partFileName(part, index) });
      }
      downloadBlob(await createZip(entries), `${baseName}-split.zip`);
    });
  }

  return (
    <div className="flex flex-col gap-6 pb-24">
      <PdfFileHeader chooseLabel={messages["Choose Another"]} file={file} onFile={setFile} />
      <PdfOpenStatus
        failed={failed}
        labels={getPdfOpenLabels(messages)}
        pdf={pdf.status === "ready" && !document ? { status: "reading" } : pdf}
        onUnlock={unlock}
      />
      {document ? (
        <>
          <IosListSection
            className="px-0"
            footer={method === "ranges" ? messages["Each range becomes its own PDF."] : undefined}
          >
            <ToolSelectRow
              label={messages["Split method"]}
              value={method}
              options={[
                { value: "ranges", label: messages["Page ranges"] },
                { value: "every-page", label: messages["Every page"] },
                { value: "every-n", label: messages["Every N pages"] },
                { value: "size", label: messages["By file size"] },
                { value: "bookmarks", label: messages["At bookmarks"] },
              ]}
              onChange={setMethod}
            />
            {method === "ranges" ? (
              <ToolTextInputRow
                label={messages.Ranges}
                value={rangeInput}
                placeholder={`1-3, 4-6, 7-${pageCount}`}
                onChange={setRangeInput}
              />
            ) : null}
            {method === "every-n" ? (
              <ToolNumberRow
                label={messages["Pages per file"]}
                min={1}
                max={pageCount}
                step={1}
                value={pagesPerFile}
                onChange={setPagesPerFile}
              />
            ) : null}
            {method === "size" ? (
              <ToolNumberRow
                label={messages["Maximum size"]}
                min={0.1}
                step={0.5}
                unit="MB"
                value={maximumMegabytes}
                onChange={setMaximumMegabytes}
              />
            ) : null}
          </IosListSection>
          {planMessage ? (
            <Text
              role={planIsError ? "alert" : "status"}
              className={cn(
                "-mt-4 px-5 text-ios-footnote",
                planIsError ? "text-ios-red" : "text-ios-secondary-label",
              )}
            >
              {planMessage}
            </Text>
          ) : null}
          {parts.length > 0 ? (
            <IosListSection className="px-0" header={`${messages.Parts} (${parts.length})`}>
              {parts.slice(0, maximumPreviewParts).map(function renderPart(part, index) {
                const firstPage = part.pages[0] ?? 1;
                return (
                  <SplitPartRow
                    // oxlint-disable-next-line react/no-array-index-key -- Parts are positional and ranges may repeat.
                    key={`${index}-${firstPage}`}
                    detail={formatMessage(messages["Pages {range}"], {
                      range: formatPageRanges(part.pages),
                    })}
                    disabled={isSaving}
                    document={document}
                    firstPage={firstPage}
                    saveLabel={messages.Save}
                    title={
                      part.title ?? formatMessage(messages["Part {number}"], { number: index + 1 })
                    }
                    onSave={function savePart() {
                      void run(async function downloadPart() {
                        downloadBlob(
                          createPdfBlob(await buildPart(part)),
                          partFileName(part, index),
                        );
                      });
                    }}
                  />
                );
              })}
            </IosListSection>
          ) : null}
        </>
      ) : null}
      {error ? (
        <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
          {error}
        </Text>
      ) : null}
      <IosFloatingActionBar>
        <button
          type="button"
          disabled={parts.length === 0 || isSaving}
          className={cn(iosFilledButtonClassName, "pointer-events-auto w-full max-w-sm")}
          onClick={saveAll}
        >
          {isSaving
            ? messages["Processing…"]
            : parts.length === 1
              ? messages["Save PDF"]
              : messages["Download ZIP"]}
        </button>
      </IosFloatingActionBar>
    </div>
  );
}
