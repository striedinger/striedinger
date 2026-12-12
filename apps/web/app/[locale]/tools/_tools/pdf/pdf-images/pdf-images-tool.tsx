"use client";
import type * as React from "react";

import { DocIcon } from "@workspace/icons/doc-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ExtractedImage } from "./extract-pdf-images";
import type { PdfImagesMessageKey } from "./pdf-images-messages";

import {
  iosChipButtonClassName,
  iosFilledButtonClassName,
} from "../../../../../../components/ios/ios-button-styles";
import { IosFloatingActionBar } from "../../../../../../components/ios/ios-floating-action-bar";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { processBatch } from "../../../../../../lib/batch";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { formatBytes } from "../../../../../../lib/format-bytes";
import { createZip } from "../../../../../../lib/tools/create-zip";
import { getBaseName } from "../../../../../../lib/tools/file-names";
import { formatPageRanges } from "../shared/page-ranges";
import { PdfFileHeader } from "../shared/pdf-file-header";
import { getPdfOpenLabels, getPdfPickerLabels } from "../shared/pdf-open-messages";
import { PdfOpenStatus } from "../shared/pdf-open-status";
import { openPdfjsDocument } from "../shared/pdfjs-document";
import { isPdfFile } from "../shared/read-pdf-bytes";
import { useUnlockedPdf } from "../shared/use-unlocked-pdf";
import { extractPdfImages } from "./extract-pdf-images";
import { PdfImageTile } from "./pdf-image-tile";
import { readPdfjsPageImages } from "./read-pdfjs-images";

interface PdfImagesToolProps {
  readonly messages: ToolMessages<PdfImagesMessageKey>;
}

interface Extraction {
  readonly bytes: Readonly<Uint8Array>;
  readonly done: boolean;
  readonly images: readonly ExtractedImage[];
  readonly progress: string;
}

const smallImageSize = 32;

async function decodeRemainingImages(
  bytes: Readonly<Uint8Array>,
  images: readonly ExtractedImage[],
  onPage: (pageNumber: number) => void,
  signal: Readonly<AbortSignal>,
) {
  const pending = images.filter(function needsPdfjs(image) {
    return !image.blob && image.width * image.height > 0;
  });
  if (pending.length === 0) return images;
  const document = await openPdfjsDocument(bytes);
  const decoded = new Map<string, Blob>();
  try {
    const pageNumbers = [
      ...new Set(
        pending.map(function firstPage(image) {
          return image.pageNumbers[0] ?? 1;
        }),
      ),
    ];
    for await (const pageNumber of processBatch(pageNumbers)) {
      signal.throwIfAborted();
      onPage(pageNumber);
      const pageImages = await readPdfjsPageImages(document, pageNumber).catch(function noImages() {
        return [];
      });
      for (const image of pending) {
        if (image.pageNumbers[0] !== pageNumber) continue;
        const matchIndex = pageImages.findIndex(function hasSameSize(candidate) {
          return candidate.width === image.width && candidate.height === image.height;
        });
        const [match] = matchIndex === -1 ? [] : pageImages.splice(matchIndex, 1);
        if (match) decoded.set(image.id, match.blob);
      }
    }
  } finally {
    await document.loadingTask.destroy();
  }
  return images.map(function withDecodedBlob(image) {
    return image.blob ? image : { ...image, blob: decoded.get(image.id) };
  });
}

const progressInterval = 150;

export function PdfImagesTool({ messages }: PdfImagesToolProps): React.JSX.Element {
  const [file, setFile] = useState<File>();
  const { pdf, unlock } = useUnlockedPdf(file);
  const bytes = pdf.status === "ready" ? pdf.bytes : undefined;
  const [extraction, setExtraction] = useState<Extraction>();
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [hideSmallImages, setHideSmallImages] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");
  const extractedBytesRef = useRef<Uint8Array>(undefined);

  useEffect(
    function extractImages(): (() => void) | undefined {
      if (!bytes || extractedBytesRef.current === bytes) return undefined;
      const controller = new AbortController();
      async function extract(source: Readonly<Uint8Array>) {
        const images: ExtractedImage[] = [];
        let lastReportTime = Number.NEGATIVE_INFINITY;
        try {
          await extractPdfImages(
            source,
            function addImage(image, index, total) {
              images.push(image);
              const now = performance.now();
              if (now - lastReportTime < progressInterval && index + 1 < total) return;
              lastReportTime = now;
              setExtraction({
                bytes: source,
                done: false,
                images: [...images],
                progress: formatMessage(messages["Reading image {current} of {total}…"], {
                  current: index + 1,
                  total,
                }),
              });
            },
            controller.signal,
          );
          const completed = await decodeRemainingImages(
            source,
            images,
            function reportPage(pageNumber) {
              setExtraction({
                bytes: source,
                done: false,
                images: [...images],
                progress: formatMessage(messages["Decoding images on page {number}…"], {
                  number: pageNumber,
                }),
              });
            },
            controller.signal,
          );
          extractedBytesRef.current = source;
          setExtraction({ bytes: source, done: true, images: completed, progress: "" });
        } catch {
          if (controller.signal.aborted) return;
          extractedBytesRef.current = source;
          setExtraction({ bytes: source, done: true, images, progress: "" });
          setError(messages["Something went wrong. Try again."]);
        }
      }
      void extract(bytes);
      return function cancelExtraction() {
        controller.abort();
      };
    },
    [bytes, messages],
  );

  function selectFiles(files: readonly File[]) {
    const pdfFile = files.find(function findIsPdfFile(entryValue) {
      return isPdfFile(entryValue);
    });
    if (!pdfFile) return;
    setFile(pdfFile);
    setSelectedIds(new Set());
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

  const current = extraction && extraction.bytes === bytes ? extraction : undefined;
  const allImages = current?.images ?? [];
  const images = hideSmallImages
    ? allImages.filter(function isLargeEnough(image) {
        return image.width >= smallImageSize || image.height >= smallImageSize;
      })
    : allImages;
  const savable = images.filter(function hasBlob(image) {
    return image.blob !== undefined;
  });
  const selected = savable.filter(function isSelected(image) {
    return selectedIds.has(image.id);
  });
  const baseName = getBaseName(file.name);
  const nameDigits = String(allImages.length).length;

  function imageFileName(image: ExtractedImage) {
    const number = String(allImages.indexOf(image) + 1).padStart(nameDigits, "0");
    const extension = image.isOriginalJpeg ? "jpg" : "png";
    return `${baseName}-page-${image.pageNumbers[0] ?? 1}-image-${number}.${extension}`;
  }

  async function save(toSave: readonly ExtractedImage[]) {
    if (isSaving || toSave.length === 0) return;
    setIsSaving(true);
    setError("");
    try {
      const [only] = toSave;
      if (toSave.length === 1 && only?.blob) {
        downloadBlob(only.blob, imageFileName(only));
        return;
      }
      const entries = toSave.flatMap(function toEntry(image) {
        return image.blob ? [{ data: image.blob, name: imageFileName(image) }] : [];
      });
      downloadBlob(await createZip(entries), `${baseName}-images.zip`);
    } catch {
      setError(messages["Something went wrong. Try again."]);
    } finally {
      setIsSaving(false);
    }
  }

  function toggleImage(id: string) {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  }

  const allSelected = savable.length > 0 && selected.length === savable.length;

  return (
    <div className="flex flex-col gap-6 pb-24">
      <PdfFileHeader
        chooseLabel={messages["Choose Another"]}
        file={file}
        onFile={function replaceFile(nextFile) {
          selectFiles([nextFile]);
        }}
      />
      <PdfOpenStatus
        labels={{
          ...getPdfOpenLabels(messages),
          opening: current?.progress ?? messages["Opening PDF…"],
        }}
        pdf={pdf.status === "ready" && !(current?.done ?? false) ? { status: "reading" } : pdf}
        onUnlock={unlock}
      />
      {(current?.done ?? false) && allImages.length === 0 ? (
        <Text
          aria-live="polite"
          aria-atomic="true"
          className="px-5 text-ios-subheadline text-ios-secondary-label"
        >
          {messages["This PDF has no embedded images. Text and vector drawings are not images."]}
        </Text>
      ) : null}
      {allImages.length > 0 ? (
        <>
          <IosListSection className="px-0">
            <IosSwitchRow
              label={messages["Hide images smaller than 32 px"]}
              checked={hideSmallImages}
              onCheckedChange={setHideSmallImages}
            />
          </IosListSection>
          <section aria-label={messages.Images} className="flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3 px-1">
              <Text as="h2" className="text-ios-body font-semibold text-ios-label tabular-nums">
                {`${messages.Images} (${images.length})`}
              </Text>
              <span className="flex items-center gap-2">
                {selected.length > 0 ? (
                  <Text
                    as="span"
                    className="text-ios-footnote text-ios-secondary-label tabular-nums"
                  >
                    {formatMessage(messages["{count} selected"], { count: selected.length })}
                  </Text>
                ) : null}
                <button
                  type="button"
                  disabled={savable.length === 0}
                  className={iosChipButtonClassName}
                  onClick={function toggleAll() {
                    setSelectedIds(
                      allSelected
                        ? new Set()
                        : new Set(
                            savable.map(function imageId(image) {
                              return image.id;
                            }),
                          ),
                    );
                  }}
                >
                  {allSelected ? messages["Deselect All"] : messages["Select All"]}
                </button>
              </span>
            </div>
            <ul className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3 lg:grid-cols-4">
              {images.map(function renderImage(image) {
                const pages =
                  image.pageNumbers.length === 1
                    ? formatMessage(messages["Page {number}"], {
                        number: image.pageNumbers[0] ?? 1,
                      })
                    : formatMessage(messages["Pages {range}"], {
                        range: formatPageRanges(image.pageNumbers),
                      });
                const size = formatMessage(messages["{width} × {height} px"], {
                  height: image.height,
                  width: image.width,
                });
                const kind = image.blob
                  ? image.isOriginalJpeg
                    ? `${messages["Original JPEG"]} · ${formatBytes(image.blob.size)}`
                    : messages["Converted to PNG"]
                  : (current?.done ?? false)
                    ? messages["This image could not be decoded."]
                    : messages["Processing…"];
                return (
                  <PdfImageTile
                    key={image.id}
                    blob={image.blob}
                    detail={`${pages} · ${kind}`}
                    label={`${size}, ${pages}`}
                    selected={selectedIds.has(image.id)}
                    title={size}
                    onToggle={function toggle() {
                      toggleImage(image.id);
                    }}
                  />
                );
              })}
            </ul>
          </section>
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
          disabled={savable.length === 0 || isSaving}
          className={cn(iosFilledButtonClassName, "pointer-events-auto w-full max-w-sm")}
          onClick={function saveImages() {
            void save(selected.length > 0 ? selected : savable);
          }}
        >
          {isSaving
            ? messages["Processing…"]
            : selected.length > 0
              ? `${messages["Save Selected"]} (${selected.length})`
              : messages["Save All"]}
        </button>
      </IosFloatingActionBar>
    </div>
  );
}
