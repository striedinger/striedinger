"use client";
import type * as React from "react";

import { DocIcon } from "@workspace/icons/doc-icon";
import { useEffect, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PdfInspection } from "./inspect-pdf";
import type { PdfInspectorMessageKey } from "./pdf-inspector-messages";
import type { PdfInspectorReply, PdfInspectorRequest } from "./pdf-inspector-worker";

import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { localBytes } from "../../../../../../lib/array-buffers";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { PdfFileHeader } from "../shared/pdf-file-header";
import { getPdfOpenLabels, getPdfPickerLabels } from "../shared/pdf-open-messages";
import { PdfOpenStatus } from "../shared/pdf-open-status";
import { isPdfFile } from "../shared/read-pdf-bytes";
import { useUnlockedPdf } from "../shared/use-unlocked-pdf";
import { InspectorDocumentSection } from "./inspector-document-section";
import { InspectorFontsSection } from "./inspector-fonts-section";
import { InspectorImagesSection } from "./inspector-images-section";
import { InspectorPagesSection } from "./inspector-pages-section";
import { InspectorSizeSection } from "./inspector-size-section";

interface PdfInspectorToolProps {
  readonly locale: string;
  readonly messages: ToolMessages<PdfInspectorMessageKey>;
}

type InspectorTab = "document" | "pages" | "fonts" | "images" | "size";

interface InspectionResult {
  readonly bytes: Readonly<Uint8Array>;
  readonly inspection?: PdfInspection;
}

export function PdfInspectorTool({ locale, messages }: PdfInspectorToolProps): React.JSX.Element {
  const [file, setFile] = useState<File>();
  const { pdf, unlock } = useUnlockedPdf(file);
  const bytes = pdf.status === "ready" ? pdf.bytes : undefined;
  const [result, setResult] = useState<InspectionResult>();
  const [tab, setTab] = useState<InspectorTab>("document");

  useEffect(
    function inspectDocument(): (() => void) | undefined {
      if (!bytes || !file) return undefined;
      let cancelled = false;
      const worker = new Worker(new URL("./pdf-inspector-worker.ts", import.meta.url), {
        type: "module",
      });
      worker.addEventListener("message", function receiveInspection<
        EventType extends MessageEvent<PdfInspectorReply>,
      >(event: Readonly<EventType>) {
        worker.terminate();
        if (cancelled) return;
        setResult(
          "inspection" in event.data ? { bytes, inspection: event.data.inspection } : { bytes },
        );
      });
      worker.addEventListener("error", function handleWorkerError() {
        worker.terminate();
        if (!cancelled) setResult({ bytes });
      });
      async function sendRequest(chosenFile: File, decryptedBytes: Readonly<Uint8Array>) {
        const originalBytes = new Uint8Array(await chosenFile.arrayBuffer());
        if (cancelled) return;
        worker.postMessage(
          { bytes: decryptedBytes, originalBytes } satisfies PdfInspectorRequest,
          [],
        );
      }
      void sendRequest(file, bytes);
      return function cancelInspection() {
        cancelled = true;
        worker.terminate();
      };
    },
    [bytes, file],
  );

  function selectFiles(files: readonly File[]) {
    const pdfFile = files.find(function findIsPdfFile(entryValue) {
      return isPdfFile(entryValue);
    });
    if (pdfFile) setFile(pdfFile);
  }

  function replaceFile(nextFile: File) {
    setFile(nextFile);
  }

  async function saveAttachment(index: number, name: string) {
    if (!bytes) return;
    const { extractPdfAttachment } = await import("./inspect-pdf");
    const data = await extractPdfAttachment(bytes, index);
    downloadBlob(new Blob([localBytes(data)]), name);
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

  const current = result && result.bytes === bytes ? result : undefined;
  const inspection = current?.inspection;
  const isInspecting = pdf.status === "ready" && !current;

  return (
    <div className="flex flex-col gap-6">
      <PdfFileHeader chooseLabel={messages["Choose Another"]} file={file} onFile={replaceFile} />
      <PdfOpenStatus
        failed={current !== undefined && !inspection}
        labels={{ ...getPdfOpenLabels(messages), opening: messages["Inspecting…"] }}
        pdf={isInspecting ? { status: "reading" } : pdf}
        onUnlock={unlock}
      />
      {inspection ? (
        <>
          <IosSegmentedControl
            label={messages["Inspector sections"]}
            value={tab}
            options={[
              { value: "document", label: messages.Document },
              { value: "pages", label: messages.Pages },
              { value: "fonts", label: messages.Fonts },
              { value: "images", label: messages.Images },
              { value: "size", label: messages.Size },
            ]}
            onChange={setTab}
          />
          <div aria-live="polite" className="flex flex-col gap-6">
            {tab === "document" ? (
              <InspectorDocumentSection
                inspection={inspection}
                locale={locale}
                messages={messages}
                onSaveAttachment={function save(index, name) {
                  void saveAttachment(index, name);
                }}
              />
            ) : null}
            {tab === "pages" ? (
              <InspectorPagesSection pages={inspection.pages} locale={locale} messages={messages} />
            ) : null}
            {tab === "fonts" ? (
              <InspectorFontsSection fonts={inspection.fonts} messages={messages} />
            ) : null}
            {tab === "images" ? (
              <InspectorImagesSection
                colorSpaces={inspection.colorSpaces}
                images={inspection.images}
                locale={locale}
                messages={messages}
              />
            ) : null}
            {tab === "size" ? (
              <InspectorSizeSection
                fileSize={file.size}
                locale={locale}
                messages={messages}
                size={inspection.size}
              />
            ) : null}
          </div>
        </>
      ) : null}
    </div>
  );
}
