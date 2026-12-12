"use client";
import type * as React from "react";

import { PhotoIcon } from "@workspace/icons/photo-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ContactSheetMessageKey } from "./contact-sheet-messages";

import {
  iosChipButtonClassName,
  iosFilledButtonClassName,
} from "../../../../../../components/ios/ios-button-styles";
import { IosFloatingActionBar } from "../../../../../../components/ios/ios-floating-action-bar";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolColorRow } from "../../../../../../components/tools/tool-color-row";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { hasText } from "../../../../../../lib/values";
import { getCanvasLimits } from "../batch-shared/canvas-limits";
import { CollectionNoticeText } from "../batch-shared/collection-notice-text";
import { downloadOutputs } from "../batch-shared/download-outputs";
import { ImageCollectionHeader } from "../batch-shared/image-collection-header";
import { useImageCollection } from "../batch-shared/use-image-collection";
import { computeContactSheet, type ContactSheetOptions } from "./contact-sheet-layout";
import { ContactSheetPreview } from "./contact-sheet-preview";
import { exportContactSheets, type SheetFormat } from "./export-contact-sheets";
import { renderContactSheet, type CaptionFields } from "./render-contact-sheet";

const maxFiles = 300;
const maxPreviewWidth = 1400;
const perSheetChoices = ["0", "12", "20", "30", "48", "100"] as const;

const formatLabels: Readonly<Record<SheetFormat, string>> = {
  png: "PNG",
  jpeg: "JPEG",
  pdf: "PDF",
};

function formatPixels(value: number) {
  return `${value} px`;
}

function formatPercent(value: number) {
  return `${value}%`;
}

interface ContactSheetProps {
  readonly messages: ToolMessages<ContactSheetMessageKey>;
}

export function ContactSheet({ messages }: ContactSheetProps): React.JSX.Element {
  const collection = useImageCollection({ bitmapMaxSide: 400, maxFiles });
  const [columns, setColumns] = useState(4);
  const [thumbnailSize, setThumbnailSize] = useState(240);
  const [gap, setGap] = useState(16);
  const [padding, setPadding] = useState(40);
  const [perSheet, setPerSheet] = useState<(typeof perSheetChoices)[number]>("0");
  const [captions, setCaptions] = useState<CaptionFields>({
    dimensions: true,
    fileName: true,
    fileSize: false,
  });
  const [title, setTitle] = useState("");
  const [background, setBackground] = useState("#ffffff");
  const [format, setFormat] = useState<SheetFormat>("png");
  const [quality, setQuality] = useState(90);
  const [pageIndex, setPageIndex] = useState(0);
  const [isExporting, setIsExporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { images } = collection;
  const options: ContactSheetOptions = {
    captionLines:
      Number(captions.fileName) + Number(captions.dimensions) + Number(captions.fileSize),
    columns,
    gap,
    hasTitle: title.trim() !== "",
    padding,
    perSheet: Number(perSheet),
    thumbnailSize,
  };
  const pages = computeContactSheet(images.length, options, getCanvasLimits());
  const currentPageIndex = Math.min(pageIndex, Math.max(0, pages.length - 1));
  const style = { background, captions, title: title.trim() };
  const firstPage = pages[0];
  const noticeLabels = {
    rejected: messages["Files that could not be read: {count}"],
    skipped: messages["Files over the limit of {max} that were skipped: {count}"],
  };

  function renderPreviewPage() {
    const page = pages[currentPageIndex];
    if (!page) return null;
    const scale = Math.min(1, maxPreviewWidth / page.width);
    return renderContactSheet(page, currentPageIndex, pages.length, images, options, style, scale);
  }

  function updateCaptions(patch: Partial<CaptionFields>) {
    setCaptions(function mergeCaptions(current) {
      return { ...current, ...patch };
    });
  }

  async function exportSheets() {
    setIsExporting(true);
    setError(null);
    try {
      const sheets = pages.map(function renderPage(page, index) {
        return renderContactSheet(page, index, pages.length, images, options, style);
      });
      const files = await exportContactSheets(sheets, format, quality);
      await downloadOutputs(files, "contact-sheets.zip");
    } catch {
      setError(messages["Something went wrong. Try again."]);
    } finally {
      setIsExporting(false);
    }
  }

  if (images.length === 0 && !collection.isLoading) {
    return (
      <>
        <ToolFilePicker
          accept="image/*"
          multiple
          icon={<PhotoIcon />}
          labels={{
            choose: messages["Select Images"],
            description:
              messages["Lay out many photos as captioned thumbnails on one or more sheets."],
            drop: messages["Drop files to add them"],
            note: messages["Your files stay on this device."],
            title: messages["Add images for the contact sheet"],
          }}
          onFiles={function addFiles(files) {
            void collection.add(files);
          }}
        />
        <CollectionNoticeText
          labels={noticeLabels}
          maxFiles={maxFiles}
          notice={collection.notice}
        />
      </>
    );
  }

  return (
    <div className="flex flex-col gap-6 pb-24">
      <ImageCollectionHeader
        labels={{
          add: messages["Add More"],
          clear: messages.Clear,
          drop: messages["Drop files to add them"],
          summary: collection.isLoading
            ? formatMessage(messages["Adding {count}…"], { count: collection.pendingCount })
            : formatMessage(messages["Images: {count}"], { count: images.length }),
        }}
        allowFolder
        folderLabel={messages["Add Folder"]}
        onClear={collection.clear}
        onFiles={function addFiles(files) {
          void collection.add(files);
        }}
      />
      <CollectionNoticeText labels={noticeLabels} maxFiles={maxFiles} notice={collection.notice} />
      {images.length > 0 ? (
        <div className="flex flex-col gap-2">
          <ContactSheetPreview label={messages.Preview} render={renderPreviewPage} />
          <div className="flex flex-wrap items-center justify-between gap-2 px-1">
            <Text
              aria-live="polite"
              className="px-4 text-ios-footnote text-ios-secondary-label tabular-nums"
            >
              {firstPage
                ? formatMessage(messages["Sheet {page} of {total} · {width} × {height} px"], {
                    height: pages[currentPageIndex]?.height ?? firstPage.height,
                    page: currentPageIndex + 1,
                    total: pages.length,
                    width: firstPage.width,
                  })
                : null}
            </Text>
            {pages.length > 1 ? (
              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={currentPageIndex === 0}
                  className={iosChipButtonClassName}
                  onClick={function showPrevious() {
                    setPageIndex(currentPageIndex - 1);
                  }}
                >
                  {messages["Previous Sheet"]}
                </button>
                <button
                  type="button"
                  disabled={currentPageIndex >= pages.length - 1}
                  className={iosChipButtonClassName}
                  onClick={function showNext() {
                    setPageIndex(currentPageIndex + 1);
                  }}
                >
                  {messages["Next Sheet"]}
                </button>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
      <IosListSection className="px-0" header={messages.Layout}>
        <ToolSliderRow
          label={messages.Columns}
          min={1}
          max={12}
          value={columns}
          onChange={setColumns}
        />
        <ToolSliderRow
          label={messages["Thumbnail size"]}
          min={80}
          max={400}
          step={10}
          value={thumbnailSize}
          formatValue={formatPixels}
          onChange={setThumbnailSize}
        />
        <ToolSliderRow
          label={messages.Spacing}
          min={0}
          max={80}
          value={gap}
          formatValue={formatPixels}
          onChange={setGap}
        />
        <ToolSliderRow
          label={messages.Margin}
          min={0}
          max={160}
          value={padding}
          formatValue={formatPixels}
          onChange={setPadding}
        />
        <ToolSelectRow
          label={messages["Images per sheet"]}
          value={perSheet}
          options={perSheetChoices.map(function createOption(choice) {
            return { value: choice, label: choice === "0" ? messages.All : choice };
          })}
          onChange={setPerSheet}
        />
        <ToolColorRow label={messages.Background} value={background} onChange={setBackground} />
      </IosListSection>
      <IosListSection className="px-0" header={messages.Captions}>
        <ToolTextInputRow
          label={messages.Title}
          value={title}
          placeholder={messages.Optional}
          onChange={setTitle}
        />
        <IosSwitchRow
          label={messages["File name"]}
          checked={captions.fileName}
          onCheckedChange={function changeFileName(fileName) {
            updateCaptions({ fileName });
          }}
        />
        <IosSwitchRow
          label={messages["Pixel dimensions"]}
          checked={captions.dimensions}
          onCheckedChange={function changeDimensions(dimensions) {
            updateCaptions({ dimensions });
          }}
        />
        <IosSwitchRow
          label={messages["File size"]}
          checked={captions.fileSize}
          onCheckedChange={function changeFileSize(fileSize) {
            updateCaptions({ fileSize });
          }}
        />
      </IosListSection>
      <div className="flex flex-col gap-2">
        <IosSegmentedControl
          label={messages.Format}
          value={format}
          options={(["png", "jpeg", "pdf"] as const).map(function createOption(value) {
            return { value, label: formatLabels[value] };
          })}
          onChange={setFormat}
        />
        {format === "png" ? null : (
          <IosListSection className="px-0" label={messages.Quality}>
            <ToolSliderRow
              label={messages.Quality}
              min={1}
              max={100}
              value={quality}
              formatValue={formatPercent}
              onChange={setQuality}
            />
          </IosListSection>
        )}
      </div>
      {hasText(error) ? (
        <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
          {error}
        </Text>
      ) : null}
      <IosFloatingActionBar>
        <button
          type="button"
          disabled={isExporting || images.length === 0 || collection.isLoading}
          className={cn(iosFilledButtonClassName, "pointer-events-auto w-full max-w-sm")}
          onClick={function startExport() {
            void exportSheets();
          }}
        >
          {isExporting
            ? messages["Processing…"]
            : pages.length > 1 && format !== "pdf"
              ? messages["Download ZIP"]
              : messages.Download}
        </button>
      </IosFloatingActionBar>
    </div>
  );
}
