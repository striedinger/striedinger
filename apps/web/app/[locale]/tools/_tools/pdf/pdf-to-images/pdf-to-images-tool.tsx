"use client";

import type { PDFDocumentProxy } from "pdfjs-dist";

import { DocIcon } from "@workspace/icons/doc-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PdfToImagesMessageKey } from "./pdf-to-images-messages";
import type { PdfToImagesWorkerReply, PdfToImagesWorkerRequest } from "./pdf-to-images-worker";
import type { PageImageRequest, RenderedPageImage } from "./render-page-images";

import {
  iosChipButtonClassName,
  iosFilledButtonClassName,
} from "../../../../../../components/ios/ios-button-styles";
import { IosFloatingActionBar } from "../../../../../../components/ios/ios-floating-action-bar";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { formatBytes } from "../../../../../../lib/format-bytes";
import { createZip } from "../../../../../../lib/tools/create-zip";
import { getBaseName } from "../../../../../../lib/tools/file-names";
import { getImageExtension } from "../../../../../../lib/tools/images";
import { describePageRangeError } from "../shared/page-range-messages";
import { expandPageRanges, parsePageRanges } from "../shared/page-ranges";
import { PdfFileHeader } from "../shared/pdf-file-header";
import { getPdfOpenLabels, getPdfPickerLabels } from "../shared/pdf-open-messages";
import { PdfOpenStatus } from "../shared/pdf-open-status";
import { isPdfFile } from "../shared/read-pdf-bytes";
import { usePdfjsDocument } from "../shared/use-pdfjs-document";
import { useUnlockedPdf } from "../shared/use-unlocked-pdf";
import { PdfToImagesOptions, type ImageExportSettings } from "./pdf-to-images-options";
import { RegionCaptureSection } from "./region-capture-section";
import { renderPageImages } from "./render-page-images";

interface PdfToImagesToolProps {
  messages: ToolMessages<PdfToImagesMessageKey>;
}

interface ExportedImage extends RenderedPageImage {
  name: string;
  url: string;
}

const defaultSettings: ImageExportSettings = {
  background: "white",
  dpi: 150,
  quality: 90,
  type: "image/png",
};

/** Previews beyond this many are listed without a picture to save memory. */
const maximumPreviews = 60;

function canRenderInWorker() {
  return typeof Worker === "function" && typeof OffscreenCanvas === "function";
}

function isWorkerReply(data: unknown): data is PdfToImagesWorkerReply {
  return (
    typeof data === "object" && data !== null && "source" in data && data.source === "pdf-to-images"
  );
}

function renderInWorker(
  bytes: Uint8Array,
  request: PageImageRequest,
  onImage: (image: RenderedPageImage) => void,
  signal: AbortSignal,
) {
  const worker = new Worker(new URL("./pdf-to-images-worker.ts", import.meta.url), {
    type: "module",
  });
  return new Promise<void>(function waitForImages(resolve, reject) {
    signal.addEventListener("abort", function stopWorker() {
      worker.terminate();
      reject(new DOMException("The export was canceled.", "AbortError"));
    });
    worker.addEventListener("message", function receiveReply(event: MessageEvent<unknown>) {
      const reply = event.data;
      if (!isWorkerReply(reply)) return;
      if (reply.type === "image") {
        onImage(reply);
        return;
      }
      worker.terminate();
      if (reply.type === "done") resolve();
      else reject(new Error("The pages could not be rendered."));
    });
    worker.addEventListener("error", function handleWorkerError() {
      worker.terminate();
      reject(new Error("The pages could not be rendered."));
    });
    worker.postMessage({ bytes, request } satisfies PdfToImagesWorkerRequest);
  });
}

export function PdfToImagesTool({ messages }: PdfToImagesToolProps) {
  const [file, setFile] = useState<File>();
  const { pdf, unlock } = useUnlockedPdf(file);
  const bytes = pdf.status === "ready" ? pdf.bytes : undefined;
  const { document, failed } = usePdfjsDocument(bytes);
  const [mode, setMode] = useState<"pages" | "region">("pages");
  const [settings, setSettings] = useState(defaultSettings);
  const [rangeInput, setRangeInput] = useState("");
  const [results, setResults] = useState<{ document: PDFDocumentProxy; images: ExportedImage[] }>();
  const [progress, setProgress] = useState("");
  const [error, setError] = useState("");
  const abortRef = useRef<AbortController>(undefined);

  useEffect(
    function releaseResults() {
      return function revokeResultUrls() {
        for (const image of results?.images ?? []) URL.revokeObjectURL(image.url);
      };
    },
    [results],
  );

  useEffect(function cancelExportOnUnmount() {
    return function cancelExport() {
      abortRef.current?.abort();
    };
  }, []);

  function selectFiles(files: File[]) {
    const pdfFile = files.find(isPdfFile);
    if (!pdfFile) return;
    abortRef.current?.abort();
    setFile(pdfFile);
    setResults(undefined);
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

  const baseName = getBaseName(file.name);
  const pageCount = document?.numPages ?? 0;
  const currentResults = results && results.document === document ? results.images : undefined;

  async function exportImages() {
    if (!document || !bytes || progress) return;
    let pages: number[];
    if (rangeInput.trim() === "") {
      pages = Array.from({ length: pageCount }, function pageAt(_, index) {
        return index + 1;
      });
    } else {
      const parsed = parsePageRanges(rangeInput, pageCount);
      if (!parsed.ok) {
        setError(describePageRangeError(parsed.error, pageCount, messages));
        return;
      }
      pages = expandPageRanges(parsed.ranges);
    }
    const controller = new AbortController();
    abortRef.current = controller;
    setError("");
    setResults(undefined);
    const request: PageImageRequest = {
      background: settings.background,
      dpi: settings.dpi,
      pages,
      quality: settings.quality / 100,
      type: settings.type,
    };
    const images: ExportedImage[] = [];
    const digits = String(pageCount).length;
    let rendered = 0;
    function reportProgress() {
      setProgress(
        formatMessage(messages["Rendering page {current} of {total}…"], {
          current: Math.min(rendered + 1, pages.length),
          total: pages.length,
        }),
      );
    }
    function receiveImage(image: RenderedPageImage) {
      rendered += 1;
      images.push({
        ...image,
        name: `${baseName}-${String(image.pageNumber).padStart(digits, "0")}.${getImageExtension(settings.type)}`,
        url: images.length < maximumPreviews ? URL.createObjectURL(image.blob) : "",
      });
      reportProgress();
    }
    reportProgress();
    try {
      if (canRenderInWorker()) {
        await renderInWorker(bytes, request, receiveImage, controller.signal);
      } else {
        await renderPageImages(document, request, receiveImage, controller.signal);
      }
      setResults({ document, images });
    } catch {
      for (const image of images) if (image.url) URL.revokeObjectURL(image.url);
      if (!controller.signal.aborted) setError(messages["Something went wrong. Try again."]);
    } finally {
      setProgress("");
    }
  }

  async function downloadAll() {
    if (!currentResults) return;
    const [onlyImage] = currentResults;
    if (currentResults.length === 1 && onlyImage) {
      downloadBlob(onlyImage.blob, onlyImage.name);
      return;
    }
    setProgress(messages["Processing…"]);
    try {
      downloadBlob(
        await createZip(
          currentResults.map(function toEntry(image) {
            return { data: image.blob, name: image.name };
          }),
        ),
        `${baseName}-images.zip`,
      );
    } finally {
      setProgress("");
    }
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
          <IosSegmentedControl
            label={messages.Mode}
            value={mode}
            options={[
              { value: "pages", label: messages.Pages },
              { value: "region", label: messages.Region },
            ]}
            onChange={setMode}
          />
          {mode === "pages" ? (
            <IosListSection className="px-0">
              <ToolTextInputRow
                label={messages["Pages to export"]}
                value={rangeInput}
                placeholder={messages["All pages"]}
                onChange={setRangeInput}
              />
            </IosListSection>
          ) : null}
          <PdfToImagesOptions
            messages={messages}
            settings={settings}
            onChange={function updateSettings(changes) {
              setSettings({ ...settings, ...changes });
            }}
          />
          {mode === "region" ? (
            <RegionCaptureSection
              baseName={baseName}
              document={document}
              messages={messages}
              settings={settings}
            />
          ) : null}
          {mode === "pages" && currentResults ? (
            <IosListSection
              className="px-0"
              header={`${messages.Results} (${currentResults.length})`}
            >
              {currentResults.map(function renderImage(image) {
                return (
                  <li
                    key={image.pageNumber}
                    className="relative flex min-h-16 items-center gap-3 px-4 py-2 not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator"
                  >
                    <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-ios-xs bg-ios-fill">
                      {image.url ? (
                        // oxlint-disable-next-line nextjs/no-img-element -- Rendered pages are local object URLs, which next/image cannot optimize.
                        <img
                          src={image.url}
                          alt=""
                          className="max-h-full max-w-full object-contain"
                        />
                      ) : null}
                    </span>
                    <span className="flex min-w-0 flex-1 flex-col">
                      <Text as="span" className="text-ios-body text-ios-label">
                        {formatMessage(messages["Page {number}"], { number: image.pageNumber })}
                      </Text>
                      <Text
                        as="span"
                        className="text-ios-footnote text-ios-secondary-label tabular-nums"
                      >
                        {`${formatMessage(messages["{width} × {height} px"], { height: image.height, width: image.width })} · ${formatBytes(image.blob.size)}`}
                      </Text>
                    </span>
                    <button
                      type="button"
                      className={iosChipButtonClassName}
                      onClick={function saveImage() {
                        downloadBlob(image.blob, image.name);
                      }}
                    >
                      {messages.Save}
                    </button>
                  </li>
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
      {mode === "pages" ? (
        <IosFloatingActionBar>
          <button
            type="button"
            disabled={!document || progress !== ""}
            className={cn(iosFilledButtonClassName, "pointer-events-auto w-full max-w-sm")}
            onClick={function runPrimaryAction() {
              void (currentResults ? downloadAll() : exportImages());
            }}
          >
            <span aria-live="polite">
              {progress ||
                (currentResults
                  ? currentResults.length === 1
                    ? messages.Download
                    : messages["Download ZIP"]
                  : messages["Export Images"])}
            </span>
          </button>
        </IosFloatingActionBar>
      ) : null}
    </div>
  );
}
