"use client";
import type { PDFDocumentProxy } from "pdfjs-dist";
import type * as React from "react";

import { ChevronLeftIcon } from "@workspace/icons/chevron-left-icon";
import { ChevronRightIcon } from "@workspace/icons/chevron-right-icon";
import { Text } from "@workspace/ui/components/text";
import { useEffect, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PdfToImagesMessageKey } from "./pdf-to-images-messages";
import type { ImageExportSettings } from "./pdf-to-images-options";
import type { PageRegion } from "./render-page-region";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { getImageExtension } from "../../../../../../lib/tools/images";
import { PageRegionSelector } from "./page-region-selector";
import { getSafeScale } from "./render-page-images";
import { renderPageRegion } from "./render-page-region";

interface RegionCaptureSectionProps {
  readonly baseName: string;
  readonly document: PDFDocumentProxy;
  readonly messages: ToolMessages<PdfToImagesMessageKey>;
  readonly settings: ImageExportSettings;
}

const navigationButtonClassName =
  "flex size-9 items-center justify-center rounded-full bg-ios-fill text-ios-tint outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 disabled:text-ios-tertiary-label [&_svg]:size-4";

export function RegionCaptureSection<Props extends RegionCaptureSectionProps>({
  baseName,
  document,
  messages,
  settings,
}: Readonly<Props>): React.JSX.Element {
  const [pageNumber, setPageNumber] = useState(1);
  const [region, setRegion] = useState<PageRegion>();
  const [pageSize, setPageSize] = useState<{
    readonly height: number;
    readonly pageNumber: number;
    readonly width: number;
  }>();
  const [status, setStatus] = useState<"idle" | "working" | "copied" | "error" | "unsupported">(
    "idle",
  );
  const pageCount = document.numPages;

  useEffect(
    function measurePage() {
      let cancelled = false;
      async function measure() {
        const page = await document.getPage(pageNumber);
        const viewport = page.getViewport({ scale: 1 });
        if (!cancelled) setPageSize({ height: viewport.height, pageNumber, width: viewport.width });
      }
      void measure();
      return function cancelMeasure() {
        cancelled = true;
      };
    },
    [document, pageNumber],
  );

  async function renderRegion(
    asPng: boolean,
  ): Promise<{ readonly blob: Blob; readonly height: number; readonly width: number } | undefined> {
    if (!region) return undefined;
    const page = await document.getPage(pageNumber);
    try {
      return await renderPageRegion(page, region, {
        background:
          settings.background === "transparent" && settings.type !== "image/jpeg"
            ? "rgba(0,0,0,0)"
            : "#ffffff",
        dpi: settings.dpi,
        quality: settings.quality / 100,
        type: asPng ? "image/png" : settings.type,
      });
    } finally {
      page.cleanup();
    }
  }

  async function capture(action: "copy" | "download") {
    setStatus("working");
    try {
      if (action === "copy") {
        if (typeof ClipboardItem !== "function") {
          setStatus("unsupported");
          return;
        }
        const pending = renderRegion(true).then(function toBlob(result) {
          if (!result) throw new Error("No area is selected.");
          return result.blob;
        });
        await navigator.clipboard.write([new ClipboardItem({ "image/png": pending })]);
        setStatus("copied");
        return;
      }
      const result = await renderRegion(false);
      if (result) {
        downloadBlob(
          result.blob,
          `${baseName}-page-${pageNumber}-area.${getImageExtension(settings.type)}`,
        );
      }
      setStatus("idle");
    } catch {
      setStatus(action === "copy" ? "unsupported" : "error");
    }
  }

  function goToPage(nextPage: number) {
    setPageNumber(nextPage);
    setRegion(undefined);
    setStatus("idle");
  }

  let outputSize: { readonly height: number; readonly width: number } | undefined;
  if (region && pageSize?.pageNumber === pageNumber) {
    const width = pageSize.width * region.width;
    const height = pageSize.height * region.height;
    const scale = getSafeScale(width, height, settings.dpi);
    outputSize = { height: Math.round(height * scale), width: Math.round(width * scale) };
  }

  return (
    <section aria-label={messages.Region} className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          aria-label={messages["Previous Page"]}
          disabled={pageNumber <= 1}
          className={navigationButtonClassName}
          onClick={function previousPage() {
            goToPage(pageNumber - 1);
          }}
        >
          <ChevronLeftIcon strokeWidth={2.6} />
        </button>
        <Text
          as="span"
          aria-live="polite"
          className="text-ios-subheadline text-ios-label tabular-nums"
        >
          {formatMessage(messages["Page {number} of {count}"], {
            count: pageCount,
            number: pageNumber,
          })}
        </Text>
        <button
          type="button"
          aria-label={messages["Next Page"]}
          disabled={pageNumber >= pageCount}
          className={navigationButtonClassName}
          onClick={function nextPage() {
            goToPage(pageNumber + 1);
          }}
        >
          <ChevronRightIcon strokeWidth={2.6} />
        </button>
      </div>
      <PageRegionSelector
        document={document}
        label={messages["Area to capture"]}
        pageNumber={pageNumber}
        region={region}
        onRegionChange={function changeRegion(nextRegion) {
          setRegion(nextRegion);
          setStatus("idle");
        }}
      />
      <Text className="px-1 text-ios-footnote text-ios-secondary-label">
        {outputSize
          ? formatMessage(messages["{width} × {height} px"], outputSize)
          : messages["Drag across the page to choose the area to capture."]}
      </Text>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={!region || status === "working"}
          className={iosChipButtonClassName}
          onClick={function copyRegion() {
            void capture("copy");
          }}
        >
          {status === "copied" ? messages.Copied : messages["Copy Image"]}
        </button>
        <button
          type="button"
          disabled={!region || status === "working"}
          className={iosChipButtonClassName}
          onClick={function downloadRegion() {
            void capture("download");
          }}
        >
          {messages.Download}
        </button>
      </div>
      {status === "unsupported" || status === "error" ? (
        <Text role="alert" className="px-1 text-ios-footnote text-ios-red">
          {status === "unsupported"
            ? messages["This browser cannot copy images. Download the image instead."]
            : messages["Something went wrong. Try again."]}
        </Text>
      ) : null}
    </section>
  );
}
