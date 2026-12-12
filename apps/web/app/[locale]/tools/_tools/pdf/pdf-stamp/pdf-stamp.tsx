"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { StandardFontFamily } from "../documents-shared/pdf-css-fonts";
import type { PdfOutput } from "../documents-shared/pdf-output";
import type { PdfImageAsset } from "../documents-shared/read-image-for-pdf";
import type { PdfSource } from "../documents-shared/read-pdf-source";
import type { PdfStampMessageKey } from "./pdf-stamp-messages";
import type {
  PageNumberFormat,
  StampContext,
  StampPosition,
  StampSettings,
  WatermarkPosition,
} from "./stamp-layout";

import {
  iosChipButtonClassName,
  iosFilledButtonClassName,
} from "../../../../../../components/ios/ios-button-styles";
import { IosFloatingActionBar } from "../../../../../../components/ios/ios-floating-action-bar";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolColorRow } from "../../../../../../components/tools/tool-color-row";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { consumeResult } from "../../../../../../lib/consume-result";
import { getDateTimeFormat } from "../../../../../../lib/intl-cache";
import { parsePageRange } from "../documents-shared/page-range";
import { getCssFontFamily } from "../documents-shared/pdf-css-fonts";
import { createPdfOutput, downloadPdfOutput } from "../documents-shared/pdf-output";
import { PdfResultSection } from "../documents-shared/pdf-result-section";
import { PdfSourceSection } from "../documents-shared/pdf-source-section";
import { millimetersToPoints } from "../documents-shared/units";
import { usePdfPageSizes } from "../documents-shared/use-pdf-page-sizes";
import { usePdfSource } from "../documents-shared/use-pdf-source";
import { isWinAnsiText } from "../documents-shared/win-ansi";
import { usePdfjsDocument } from "../shared/use-pdfjs-document";
import { layoutStamps, pageNumberFormats, stampPositions } from "./stamp-layout";
import { StampPreview } from "./stamp-preview";

type StampMode = StampSettings["mode"];
type DateStyle = "short" | "medium" | "long" | "full";

interface PdfStampProps {
  readonly locale: string;
  readonly messages: ToolMessages<PdfStampMessageKey>;
}

const positionLabels = {
  "bottom-center": "Bottom Center",
  "bottom-left": "Bottom Left",
  "bottom-right": "Bottom Right",
  "top-center": "Top Center",
  "top-left": "Top Left",
  "top-right": "Top Right",
} as const satisfies Record<StampPosition, PdfStampMessageKey>;

const previewPageLimit = 4;

function todayInputValue() {
  const today = new Date();
  return `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
}

function formatDateValue(locale: string, value: string, dateStyle: DateStyle) {
  const date = new Date(`${value}T12:00:00`);
  return Number.isNaN(date.getTime())
    ? value
    : getDateTimeFormat(locale, { dateStyle }).format(date);
}

export function PdfStamp({ locale, messages }: PdfStampProps): React.JSX.Element {
  const {
    mode,
    range,
    fontFamily,
    bold,
    color,
    watermarkFontSize,
    edgeFontSize,
    marginMillimeters,
    watermark,
    watermarkImage,
    numbers,
    headerFooter,
    dateValue,
    dateStyle,
    datePosition,
    bates,
    pdf,
    source,
    document,
    pageSizes,
    isProcessing,
    error,
    setResult,
    output,
    pageCount,
    pageIndexes,
    isWatermark,
    dateText,
    settings,
    context,
    previewIndexes,
    usesImageText,
    setMode,
    setRange,
    setFontFamily,
    setBold,
    setColor,
    setWatermarkFontSize,
    setEdgeFontSize,
    setMarginMillimeters,
    setNumbers,
    setHeaderFooter,
    setDateValue,
    setDateStyle,
    setDatePosition,
    setBates,
    changed,
    applyStamps,
    updateWatermark,
    chooseWatermarkImage,
  } = useStampPreview(locale, messages);
  const positionOptions = stampPositions.map(function createOption(position) {
    return { value: position, label: messages[positionLabels[position]] };
  });
  const canStamp =
    Boolean(pageIndexes?.length) &&
    !(isWatermark && watermark.kind === "image" && !watermarkImage) &&
    !(isWatermark && watermark.kind === "text" && !watermark.text.trim());

  return (
    <div className="flex flex-col gap-6 pb-24">
      <PdfSourceSection messages={messages} pdf={pdf} disabled={isProcessing} />
      {source ? (
        <>
          <IosListSection className="px-0">
            <ToolSelectRow<StampMode>
              label={messages.Mode}
              value={mode}
              options={[
                { value: "watermark", label: messages.Watermark },
                { value: "numbers", label: messages["Page Numbers"] },
                { value: "header-footer", label: messages["Header & Footer"] },
                { value: "date", label: messages.Date },
                { value: "bates", label: messages.Bates },
              ]}
              onChange={changed(setMode)}
            />
          </IosListSection>
          {document && pageSizes && previewIndexes.length > 0 ? (
            <section
              aria-label={messages.Preview}
              className="grid grid-cols-2 gap-4 sm:grid-cols-4"
            >
              {previewIndexes.map(function renderPreview(pageIndex, ordinal) {
                const size = pageSizes[pageIndex];
                if (!size) return null;
                return (
                  <StampPreview
                    key={pageIndex}
                    document={document}
                    pageNumber={pageIndex + 1}
                    label={formatMessage(messages["Page {number}"], { number: pageIndex + 1 })}
                    size={size}
                    color={color}
                    fontFamily={getCssFontFamily(fontFamily)}
                    fontWeight={bold ? "bold" : "normal"}
                    imageUrl={watermarkImage?.url}
                    stamps={layoutStamps(
                      settings,
                      { index: pageIndex, ordinal, size },
                      { pageCount, stampedCount: pageIndexes?.length ?? 0 },
                      context,
                    )}
                  />
                );
              })}
            </section>
          ) : null}
          <IosListSection
            className="px-0"
            footer={
              pageIndexes ? (
                mode === "numbers" ? (
                  messages["Pages are numbered in the order they appear in the range."]
                ) : (
                  messages["Enter pages like 1-3, 5, 8-."]
                )
              ) : (
                <span role="alert" className="text-ios-red">
                  {messages["That page range is not valid."]}
                </span>
              )
            }
          >
            <ToolTextInputRow
              label={messages["Page Range"]}
              placeholder={messages["All Pages"]}
              value={range}
              onChange={changed(setRange)}
            />
          </IosListSection>
          {isWatermark ? (
            <IosListSection className="px-0" header={messages.Watermark}>
              <li className="px-4 py-2">
                <IosSegmentedControl
                  label={messages.Type}
                  value={watermark.kind}
                  options={[
                    { value: "text", label: messages.Text },
                    { value: "image", label: messages.Image },
                  ]}
                  onChange={function changeKind(kind) {
                    updateWatermark({ kind });
                  }}
                />
              </li>
              {watermark.kind === "text" ? (
                <ToolTextInputRow
                  label={messages.Text}
                  value={watermark.text}
                  onChange={function changeText(text) {
                    updateWatermark({ text });
                  }}
                />
              ) : (
                <>
                  <li className="flex min-h-11 items-center justify-between gap-3 px-4 py-1.5">
                    <Text as="span" className="text-ios-body text-ios-label">
                      {messages.Image}
                    </Text>
                    <ToolFileButton
                      accept="image/*"
                      label={messages["Choose Image"]}
                      onFiles={function chooseImage(files) {
                        void chooseWatermarkImage(files);
                      }}
                    />
                  </li>
                  <ToolSliderRow
                    label={messages["Image Size"]}
                    min={5}
                    max={100}
                    value={Math.round(watermark.imageScale * 100)}
                    formatValue={formatPercent}
                    onChange={function changeScale(value) {
                      updateWatermark({ imageScale: value / 100 });
                    }}
                  />
                </>
              )}
              <ToolSliderRow
                label={messages.Opacity}
                min={5}
                max={100}
                value={Math.round(watermark.opacity * 100)}
                formatValue={formatPercent}
                onChange={function changeOpacity(value) {
                  updateWatermark({ opacity: value / 100 });
                }}
              />
              <ToolSliderRow
                label={messages.Rotation}
                min={-90}
                max={90}
                step={5}
                value={watermark.rotation}
                formatValue={formatDegrees}
                onChange={function changeRotation(rotation) {
                  updateWatermark({ rotation });
                }}
              />
              <IosSwitchRow
                label={messages["Tile Across Page"]}
                checked={watermark.tiled}
                onCheckedChange={function changeTiled(tiled) {
                  updateWatermark({ tiled });
                }}
              />
              {watermark.tiled ? null : (
                <ToolSelectRow<WatermarkPosition>
                  label={messages.Position}
                  value={watermark.position}
                  options={[{ value: "center", label: messages.Center }, ...positionOptions]}
                  onChange={function changePosition(position) {
                    updateWatermark({ position });
                  }}
                />
              )}
            </IosListSection>
          ) : null}
          {isWatermark && watermark.kind === "text" ? (
            <div className="-mt-4 flex flex-wrap gap-2 px-1">
              {(["DRAFT", "CONFIDENTIAL"] as const).map(function renderPreset(preset) {
                return (
                  <button
                    key={preset}
                    type="button"
                    className={iosChipButtonClassName}
                    onClick={function applyPreset() {
                      updateWatermark({ text: messages[preset] });
                    }}
                  >
                    {messages[preset]}
                  </button>
                );
              })}
            </div>
          ) : null}
          {mode === "numbers" ? (
            <IosListSection className="px-0" header={messages["Page Numbers"]}>
              <ToolSelectRow<PageNumberFormat>
                label={messages["Number Format"]}
                value={numbers.format}
                options={pageNumberFormats.map(function createFormatOption(format) {
                  return { value: format, label: getFormatLabel(format, messages) };
                })}
                onChange={function changeFormat(format) {
                  setNumbers({ ...numbers, format });
                  setResult(undefined);
                }}
              />
              <ToolSelectRow<StampPosition>
                label={messages.Position}
                value={numbers.position}
                options={positionOptions}
                onChange={function changePosition(position) {
                  setNumbers({ ...numbers, position });
                  setResult(undefined);
                }}
              />
              <ToolNumberRow
                label={messages["Start At"]}
                min={0}
                step={1}
                value={numbers.start}
                onChange={function changeStart(start) {
                  setNumbers({ ...numbers, start: Number.isFinite(start) ? Math.round(start) : 1 });
                  setResult(undefined);
                }}
              />
              <IosSwitchRow
                label={messages["Skip First Page"]}
                checked={numbers.skipFirst}
                onCheckedChange={function changeSkip(skipFirst) {
                  setNumbers({ ...numbers, skipFirst });
                  setResult(undefined);
                }}
              />
            </IosListSection>
          ) : null}
          {mode === "header-footer" ? (
            <IosListSection
              className="px-0"
              header={messages["Header & Footer"]}
              footer={
                messages[
                  "Use {page}, {pages}, {date}, {filename}, and {title} to fill in details for each page."
                ]
              }
            >
              {stampPositions.map(function renderSlot(position) {
                return (
                  <ToolTextInputRow
                    key={position}
                    label={messages[positionLabels[position]]}
                    value={headerFooter[position]}
                    onChange={function changeSlot(value) {
                      setHeaderFooter({ ...headerFooter, [position]: value });
                      setResult(undefined);
                    }}
                  />
                );
              })}
            </IosListSection>
          ) : null}
          {mode === "date" ? (
            <IosListSection className="px-0" header={messages.Date} footer={dateText}>
              <ToolTextInputRow
                label={messages.Date}
                type="date"
                value={dateValue}
                onChange={changed(setDateValue)}
              />
              <ToolSelectRow<DateStyle>
                label={messages["Date Style"]}
                value={dateStyle}
                options={[
                  { value: "short", label: messages.Short },
                  { value: "medium", label: messages.Medium },
                  { value: "long", label: messages.Long },
                  { value: "full", label: messages.Full },
                ]}
                onChange={changed(setDateStyle)}
              />
              <ToolSelectRow<StampPosition>
                label={messages.Position}
                value={datePosition}
                options={positionOptions}
                onChange={changed(setDatePosition)}
              />
            </IosListSection>
          ) : null}
          {mode === "bates" ? (
            <IosListSection
              className="px-0"
              header={messages.Bates}
              footer={`${messages.Example}: ${bates.prefix}${String(bates.start).padStart(Math.max(1, bates.digits), "0")}${bates.suffix}`}
            >
              <ToolTextInputRow
                label={messages.Prefix}
                value={bates.prefix}
                onChange={function changePrefix(prefix) {
                  setBates({ ...bates, prefix });
                  setResult(undefined);
                }}
              />
              <ToolNumberRow
                label={messages["Start At"]}
                min={0}
                step={1}
                value={bates.start}
                onChange={function changeStart(start) {
                  setBates({ ...bates, start: Number.isFinite(start) ? Math.round(start) : 1 });
                  setResult(undefined);
                }}
              />
              <ToolNumberRow
                label={messages.Digits}
                min={1}
                max={12}
                step={1}
                value={bates.digits}
                onChange={function changeDigits(digits) {
                  setBates({ ...bates, digits: Number.isFinite(digits) ? Math.round(digits) : 6 });
                  setResult(undefined);
                }}
              />
              <ToolTextInputRow
                label={messages.Suffix}
                value={bates.suffix}
                onChange={function changeSuffix(suffix) {
                  setBates({ ...bates, suffix });
                  setResult(undefined);
                }}
              />
              <ToolSelectRow<StampPosition>
                label={messages.Position}
                value={bates.position}
                options={positionOptions}
                onChange={function changePosition(position) {
                  setBates({ ...bates, position });
                  setResult(undefined);
                }}
              />
            </IosListSection>
          ) : null}
          <IosListSection
            className="px-0"
            header={messages.Options}
            footer={
              usesImageText
                ? messages[
                    "Text in scripts the standard PDF fonts lack, such as Chinese or Cyrillic, is added as a sharp image."
                  ]
                : undefined
            }
          >
            <ToolSelectRow<StandardFontFamily>
              label={messages.Font}
              value={fontFamily}
              options={[
                { value: "helvetica", label: "Helvetica" },
                { value: "times", label: "Times" },
                { value: "courier", label: "Courier" },
              ]}
              onChange={changed(setFontFamily)}
            />
            <IosSwitchRow label={messages.Bold} checked={bold} onCheckedChange={changed(setBold)} />
            <ToolSliderRow
              label={messages["Font Size"]}
              min={isWatermark ? 12 : 6}
              max={isWatermark ? 200 : 36}
              value={isWatermark ? watermarkFontSize : edgeFontSize}
              formatValue={formatPoints}
              onChange={changed(isWatermark ? setWatermarkFontSize : setEdgeFontSize)}
            />
            <ToolColorRow label={messages.Color} value={color} onChange={changed(setColor)} />
            <ToolNumberRow
              label={messages.Margin}
              unit="mm"
              min={0}
              max={100}
              value={marginMillimeters}
              onChange={changed(setMarginMillimeters)}
            />
          </IosListSection>
          {error ? (
            <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
              {error}
            </Text>
          ) : null}
          {output ? (
            <PdfResultSection
              heading={messages.Result}
              downloadLabel={messages.Download}
              name={output.name}
              size={output.blob.size}
              onDownload={function download() {
                downloadPdfOutput(output);
              }}
            />
          ) : null}
          <IosFloatingActionBar>
            <button
              type="button"
              disabled={isProcessing || !canStamp}
              className={cn(iosFilledButtonClassName, "pointer-events-auto w-full max-w-sm")}
              onClick={function startStamping() {
                void applyStamps();
              }}
            >
              {isProcessing ? messages["Processing…"] : messages["Stamp PDF"]}
            </button>
          </IosFloatingActionBar>
        </>
      ) : null}
    </div>
  );
}

function formatPercent(value: number) {
  return `${value}%`;
}

function formatDegrees(value: number) {
  return `${value}°`;
}

function formatPoints(value: number) {
  return `${value} pt`;
}

function getFormatLabel(format: PageNumberFormat, messages: ToolMessages<PdfStampMessageKey>) {
  switch (format) {
    case "plain":
      return "1, 2, 3";
    case "page-of-total":
      return formatMessage(messages["Page {page} of {pages}"], { page: 1, pages: "N" });
    case "dashes":
      return "- 1 -";
    case "roman-lower":
      return messages["Roman (i, ii, iii)"];
    case "roman-upper":
      return messages["Roman (I, II, III)"];
    default:
      throw new RangeError("Unexpected format");
  }
}

function useStampPreview(locale: string, messages: ToolMessages<PdfStampMessageKey>) {
  const pdf = usePdfSource();
  const source = pdf.source;
  const document = usePdfjsDocument(source?.bytes).document;
  const pageSizes = usePdfPageSizes(document);
  const [mode, setMode] = useState<StampMode>("watermark");
  const [range, setRange] = useState("");
  const [fontFamily, setFontFamily] = useState<StandardFontFamily>("helvetica");
  const [bold, setBold] = useState(true);
  const [color, setColor] = useState("#d70015");
  const [watermarkFontSize, setWatermarkFontSize] = useState(64);
  const [edgeFontSize, setEdgeFontSize] = useState(10);
  const [marginMillimeters, setMarginMillimeters] = useState(12);
  const [watermark, setWatermark] = useState<StampSettings["watermark"]>({
    imageAspect: undefined,
    imageScale: 0.4,
    kind: "text",
    opacity: 0.25,
    position: "center",
    rotation: 45,
    text: messages.DRAFT,
    tiled: false,
  });
  const [watermarkImage, setWatermarkImage] = useState<PdfImageAsset>();
  const [numbers, setNumbers] = useState<StampSettings["numbers"]>({
    format: "page-of-total",
    position: "bottom-center",
    skipFirst: false,
    start: 1,
  });
  const [headerFooter, setHeaderFooter] = useState<Record<StampPosition, string>>({
    "bottom-center": "{page} / {pages}",
    "bottom-left": "",
    "bottom-right": "",
    "top-center": "",
    "top-left": "{title}",
    "top-right": "{date}",
  });
  const [dateValue, setDateValue] = useState(todayInputValue);
  const [dateStyle, setDateStyle] = useState<DateStyle>("long");
  const [datePosition, setDatePosition] = useState<StampPosition>("top-right");
  const [bates, setBates] = useState<StampSettings["bates"]>({
    digits: 6,
    position: "bottom-right",
    prefix: "",
    start: 1,
    suffix: "",
  });
  const [title, setTitle] = useState<{ readonly document: unknown; readonly title: string }>();
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{
    readonly output: PdfOutput;
    readonly source: PdfSource;
  }>();
  const output = result && result.source === source ? result.output : undefined;

  useEffect(
    function readTitle(): (() => void) | undefined {
      if (!document) return undefined;
      let cancelled = false;
      consumeResult(
        document.getMetadata(),
        function keepTitle(metadata: { readonly info: object }) {
          const info = metadata.info as { readonly Title?: unknown };
          if (!cancelled) {
            setTitle({ document, title: typeof info.Title === "string" ? info.Title : "" });
          }
        },
      ).catch(function ignoreFailure() {});
      return function cancel() {
        cancelled = true;
      };
    },
    [document],
  );

  const pageCount = source?.pageCount ?? 0;
  const pageIndexes = parsePageRange(range, pageCount);
  const isWatermark = mode === "watermark";
  const dateText = formatDateValue(locale, dateValue, dateStyle);
  const settings: StampSettings = {
    bates,
    date: { position: datePosition, text: dateText },
    fontSize: isWatermark ? watermarkFontSize : edgeFontSize,
    headerFooter,
    margin: millimetersToPoints(Number.isFinite(marginMillimeters) ? marginMillimeters : 0),
    mode,
    numbers,
    watermark: {
      ...watermark,
      imageAspect: watermarkImage ? watermarkImage.width / watermarkImage.height : undefined,
    },
  };
  const context: StampContext = {
    date: formatDateValue(locale, dateValue, "medium"),
    fileName: source?.file.name ?? "",
    pageOfTotalTemplate: messages["Page {page} of {pages}"],
    title:
      (title && title.document === document ? title.title : "") ||
      (source?.file.name.replace(/\.pdf$/iu, "") ?? ""),
  };
  const previewIndexes = (pageIndexes ?? []).slice(0, previewPageLimit);
  const stampedTexts = previewIndexes.flatMap(function collectTexts(pageIndex, ordinal) {
    const size = pageSizes?.[pageIndex];
    if (!size) return [];
    return layoutStamps(
      settings,
      { index: pageIndex, ordinal, size },
      { pageCount, stampedCount: pageIndexes?.length ?? 0 },
      context,
    ).flatMap(function readText(stamp) {
      return stamp.kind === "text" ? [stamp.text] : [];
    });
  });
  const usesImageText = stampedTexts.some(function needsImage(text) {
    return !isWinAnsiText(text);
  });

  function changed<Value>(update: (value: Value) => void) {
    return function applyChange(value: Value) {
      update(value);
      setResult(undefined);
    };
  }

  function updateWatermark(patch: Partial<StampSettings["watermark"]>) {
    setWatermark(function applyPatch(previous) {
      return { ...previous, ...patch };
    });
    setResult(undefined);
  }

  async function chooseWatermarkImage(files: readonly File[]) {
    const [file] = files;
    if (!file) return;
    try {
      const { readImageForPdf } = await import("../documents-shared/read-image-for-pdf");
      setWatermarkImage(await readImageForPdf(file));
      updateWatermark({ kind: "image" });
    } catch {
      setError(messages["This file could not be read."]);
    }
  }

  async function applyStamps() {
    if (!source || !pageIndexes || isProcessing) return;
    setIsProcessing(true);
    setError("");
    try {
      const { stampPdf } = await import("./stamp-pdf");
      const bytes = await stampPdf(
        source.bytes,
        settings,
        pageIndexes,
        context,
        { bold, color, family: fontFamily },
        watermarkImage,
      );
      setResult({ output: createPdfOutput(bytes, source.file.name, "stamped"), source });
    } catch {
      setError(messages["Something went wrong. Try again."]);
    } finally {
      setIsProcessing(false);
    }
  }

  return {
    mode,
    range,
    fontFamily,
    bold,
    color,
    watermarkFontSize,
    edgeFontSize,
    marginMillimeters,
    watermark,
    watermarkImage,
    numbers,
    headerFooter,
    dateValue,
    dateStyle,
    datePosition,
    bates,
    pdf,
    source,
    document,
    pageSizes,
    isProcessing,
    error,
    setResult,
    output,
    pageCount,
    pageIndexes,
    isWatermark,
    dateText,
    settings,
    context,
    previewIndexes,
    usesImageText,
    setMode,
    setRange,
    setFontFamily,
    setBold,
    setColor,
    setWatermarkFontSize,
    setEdgeFontSize,
    setMarginMillimeters,
    setNumbers,
    setHeaderFooter,
    setDateValue,
    setDateStyle,
    setDatePosition,
    setBates,
    changed,
    applyStamps,
    updateWatermark,
    chooseWatermarkImage,
  };
}
