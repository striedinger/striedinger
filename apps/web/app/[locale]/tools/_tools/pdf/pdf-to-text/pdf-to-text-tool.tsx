"use client";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type * as React from "react";

import { DocIcon } from "@workspace/icons/doc-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PdfToTextMessageKey } from "./pdf-to-text-messages";
import type { TextBlock } from "./reconstruct-text";

import { iosFilledButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosFloatingActionBar } from "../../../../../../components/ios/ios-floating-action-bar";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { getBaseName } from "../../../../../../lib/tools/file-names";
import { PdfFileHeader } from "../shared/pdf-file-header";
import { getPdfOpenLabels, getPdfPickerLabels } from "../shared/pdf-open-messages";
import { PdfOpenStatus } from "../shared/pdf-open-status";
import { isPdfFile } from "../shared/read-pdf-bytes";
import { usePdfjsDocument } from "../shared/use-pdfjs-document";
import { useUnlockedPdf } from "../shared/use-unlocked-pdf";
import { extractTextBlocks } from "./extract-text-blocks";
import { PdfTextStatistics } from "./pdf-text-statistics";
import { toHtml, toPlainText } from "./reconstruct-text";

interface PdfToTextToolProps {
  readonly locale: string;
  readonly messages: ToolMessages<PdfToTextMessageKey>;
}

interface Extraction {
  readonly document: PDFDocumentProxy;
  readonly pages?: readonly TextBlock[][];
  readonly progress: number;
}

const maximumShownCharacters = 400_000;

export function PdfToTextTool({ locale, messages }: PdfToTextToolProps): React.JSX.Element {
  const [file, setFile] = useState<File>();
  const { pdf, unlock } = useUnlockedPdf(file);
  const bytes = pdf.status === "ready" ? pdf.bytes : undefined;
  const { document, failed } = usePdfjsDocument(bytes);
  const [extraction, setExtraction] = useState<Extraction>();
  const [format, setFormat] = useState<"text" | "html">("text");
  const [pageSeparators, setPageSeparators] = useState(true);
  const [reflow, setReflow] = useState(false);
  const [error, setError] = useState("");
  const extractedDocumentRef = useRef<PDFDocumentProxy>(undefined);

  useEffect(
    function extractText(): (() => void) | undefined {
      if (!document || extractedDocumentRef.current === document) return undefined;
      const controller = new AbortController();
      async function extract<OpenedDocumentType extends PDFDocumentProxy>(
        openedDocument: Readonly<OpenedDocumentType>,
      ) {
        try {
          const pages = await extractTextBlocks(
            openedDocument,
            function reportPage(pageNumber) {
              setExtraction({ document: openedDocument, progress: pageNumber });
            },
            controller.signal,
          );
          extractedDocumentRef.current = openedDocument;
          setExtraction({ document: openedDocument, pages, progress: openedDocument.numPages });
        } catch {
          if (!controller.signal.aborted) setError(messages["Something went wrong. Try again."]);
        }
      }
      void extract(document);
      return function cancelExtraction() {
        controller.abort();
      };
    },
    [document, messages],
  );

  function selectFiles(files: readonly File[]) {
    const pdfFile = files.find(function findIsPdfFile(entryValue) {
      return isPdfFile(entryValue);
    });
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

  const current = extraction?.document === document ? extraction : undefined;
  const pages = current?.pages;
  const pageLabel = messages["Page {number}"];
  const output = pages
    ? format === "html"
      ? toHtml(pages, {
          pageLabel: pageSeparators ? pageLabel : undefined,
          title: getBaseName(file.name),
        })
      : toPlainText(pages, {
          pageSeparator: pageSeparators ? `--- ${pageLabel} ---` : undefined,
          reflow,
        })
    : "";
  const pageTexts =
    pages?.map(function pageText<Item extends TextBlock>(blocks: readonly Readonly<Item>[]) {
      return toPlainText([blocks], { pageSeparator: undefined, reflow: true });
    }) ?? [];
  const hasText = pageTexts.some(function containsText(text) {
    return text.trim() !== "";
  });

  return (
    <div className="flex flex-col gap-6 pb-24">
      <PdfFileHeader chooseLabel={messages["Choose Another"]} file={file} onFile={setFile} />
      <PdfOpenStatus
        failed={failed}
        labels={{
          ...getPdfOpenLabels(messages),
          opening:
            document && current
              ? formatMessage(messages["Reading page {current} of {total}…"], {
                  current: current.progress,
                  total: document.numPages,
                })
              : messages["Opening PDF…"],
        }}
        pdf={pdf.status === "ready" && !pages ? { status: "reading" } : pdf}
        onUnlock={unlock}
      />
      {pages && !hasText ? (
        <Text
          aria-live="polite"
          aria-atomic="true"
          className="px-5 text-ios-subheadline text-ios-secondary-label"
        >
          {
            messages[
              "This PDF has no text layer. It may be a scan, and text in images cannot be extracted here."
            ]
          }
        </Text>
      ) : null}
      {pages && hasText ? (
        <>
          <IosListSection className="px-0">
            <li className="px-4 py-2.5">
              <IosSegmentedControl
                label={messages.Format}
                value={format}
                options={[
                  { value: "text", label: messages["Plain Text"] },
                  { value: "html", label: messages.HTML },
                ]}
                onChange={setFormat}
              />
            </li>
            <IosSwitchRow
              label={messages["Page separators"]}
              checked={pageSeparators}
              onCheckedChange={setPageSeparators}
            />
            {format === "text" ? (
              <IosSwitchRow
                label={messages["Join lines into paragraphs"]}
                checked={reflow}
                onCheckedChange={setReflow}
              />
            ) : null}
          </IosListSection>
          <ToolTextPane
            heading={messages.Output}
            value={output.slice(0, maximumShownCharacters)}
            monospace={format === "html"}
            size="lg"
            action={
              <ToolCopyButton label={messages.Copy} copiedLabel={messages.Copied} value={output} />
            }
          />
          <PdfTextStatistics locale={locale} messages={messages} pageTexts={pageTexts} />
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
          disabled={!hasText}
          className={cn(iosFilledButtonClassName, "pointer-events-auto w-full max-w-sm")}
          onClick={function downloadOutput() {
            const isHtml = format === "html";
            downloadBlob(
              new Blob([output], { type: isHtml ? "text/html" : "text/plain" }),
              `${getBaseName(file.name)}.${isHtml ? "html" : "txt"}`,
            );
          }}
        >
          {messages.Download}
        </button>
      </IosFloatingActionBar>
    </div>
  );
}
