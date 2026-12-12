"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PdfOutput } from "../documents-shared/pdf-output";
import type { PdfSource } from "../documents-shared/read-pdf-source";
import type { PageSizeOperation } from "./apply-page-size";
import type { DisplayMargins } from "./page-boxes";
import type { PdfPageSizeMessageKey } from "./pdf-page-size-messages";

import {
  iosChipButtonClassName,
  iosFilledButtonClassName,
} from "../../../../../../components/ios/ios-button-styles";
import { IosFloatingActionBar } from "../../../../../../components/ios/ios-floating-action-bar";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { processBatch } from "../../../../../../lib/batch";
import { parsePageRange } from "../documents-shared/page-range";
import { PageStepper } from "../documents-shared/page-stepper";
import { createPdfOutput, downloadPdfOutput } from "../documents-shared/pdf-output";
import { PdfOutputPreview } from "../documents-shared/pdf-output-preview";
import { PdfResultSection } from "../documents-shared/pdf-result-section";
import { PdfSourceSection } from "../documents-shared/pdf-source-section";
import { millimetersToPoints } from "../documents-shared/units";
import { usePdfPageSizes } from "../documents-shared/use-pdf-page-sizes";
import { usePdfSource } from "../documents-shared/use-pdf-source";
import { paperSizes } from "../shared/paper-sizes";
import { usePdfjsDocument } from "../shared/use-pdfjs-document";
import { CropPreview } from "./crop-preview";

type SizeMode = "crop" | "margins" | "resize";
type TargetPaper = "A4" | "A5" | "A3" | "Letter" | "Legal" | "custom";

interface PdfPageSizeProps {
  readonly messages: ToolMessages<PdfPageSizeMessageKey>;
}

const sides = [
  ["top", "Top"],
  ["right", "Right"],
  ["bottom", "Bottom"],
  ["left", "Left"],
] as const satisfies readonly (readonly [keyof DisplayMargins, PdfPageSizeMessageKey])[];

const noMargins: DisplayMargins = { bottom: 0, left: 0, right: 0, top: 0 };
const pointsPerMillimeter = 72 / 25.4;

function marginsToPoints(margins: DisplayMargins): DisplayMargins {
  return {
    bottom: millimetersToPoints(Number.isFinite(margins.bottom) ? margins.bottom : 0),
    left: millimetersToPoints(Number.isFinite(margins.left) ? margins.left : 0),
    right: millimetersToPoints(Number.isFinite(margins.right) ? margins.right : 0),
    top: millimetersToPoints(Number.isFinite(margins.top) ? margins.top : 0),
  };
}

function marginsToMillimeters(margins: DisplayMargins): DisplayMargins {
  return {
    bottom: Math.round(margins.bottom / pointsPerMillimeter),
    left: Math.round(margins.left / pointsPerMillimeter),
    right: Math.round(margins.right / pointsPerMillimeter),
    top: Math.round(margins.top / pointsPerMillimeter),
  };
}

export function PdfPageSize({ messages }: PdfPageSizeProps): React.JSX.Element {
  const pdf = usePdfSource();
  const source = pdf.source;
  const document = usePdfjsDocument(source?.bytes).document;
  const pageSizes = usePdfPageSizes(document);
  const [mode, setMode] = useState<SizeMode>("crop");
  const [range, setRange] = useState("");
  const [cropMargins, setCropMargins] = useState<DisplayMargins>(noMargins);
  const [trimEachPage, setTrimEachPage] = useState(false);
  const [addedMargins, setAddedMargins] = useState<DisplayMargins>({
    bottom: 10,
    left: 15,
    right: 10,
    top: 10,
  });
  const [mirror, setMirror] = useState(false);
  const [paper, setPaper] = useState<TargetPaper>("A4");
  const [customSize, setCustomSize] = useState({ height: 297, width: 210 });
  const [scaling, setScaling] = useState<"fit" | "fill">("fit");
  const [matchOrientation, setMatchOrientation] = useState(true);
  const [previewIndex, setPreviewIndex] = useState(0);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<{
    readonly output: PdfOutput;
    readonly source: PdfSource;
  }>();
  const output = result && result.source === source ? result.output : undefined;

  const pageCount = source?.pageCount ?? 0;
  const pageIndexes = parsePageRange(range, pageCount);
  const shownIndex = Math.min(previewIndex, Math.max(0, pageCount - 1));
  const shownSize = pageSizes?.[shownIndex];

  function changed<Value>(update: (value: Value) => void) {
    return function applyChange(value: Value) {
      update(value);
      setResult(undefined);
    };
  }

  async function detectShownPage() {
    if (!document) return;
    const { detectWhiteSpace } = await import("./detect-white-space");
    const margins = await detectWhiteSpace(document, shownIndex + 1);
    if (margins) {
      setCropMargins(marginsToMillimeters(margins));
      setResult(undefined);
    }
  }

  async function createOperation(indexes: readonly number[]): Promise<PageSizeOperation> {
    if (mode === "crop") {
      const fixedMargins = marginsToPoints(cropMargins);
      if (!trimEachPage || !document) {
        return {
          kind: "crop",
          marginsForPage() {
            return fixedMargins;
          },
        };
      }
      const { detectWhiteSpace } = await import("./detect-white-space");
      const detected = new Map<number, DisplayMargins | undefined>();
      for await (const index of processBatch(indexes)) {
        detected.set(index, await detectWhiteSpace(document, index + 1));
      }
      return {
        kind: "crop",
        marginsForPage(pageIndex) {
          return detected.get(pageIndex);
        },
      };
    }
    if (mode === "margins") {
      return { kind: "margins", margins: marginsToPoints(addedMargins), mirror };
    }
    const named = paperSizes.find(function matchesName(size) {
      return size.name === paper;
    });
    const target = named
      ? { height: named.height, width: named.width }
      : {
          height: millimetersToPoints(customSize.height || 297),
          width: millimetersToPoints(customSize.width || 210),
        };
    return { kind: "resize", matchOrientation, scaling, target };
  }

  async function apply() {
    if (!source || !pageIndexes || isProcessing) return;
    setIsProcessing(true);
    setError("");
    try {
      const [{ applyPageSize }, operation] = await Promise.all([
        import("./apply-page-size"),
        createOperation(pageIndexes),
      ]);
      const bytes = await applyPageSize(source.bytes, pageIndexes, operation);
      const suffix = mode === "crop" ? "cropped" : mode === "margins" ? "margins" : "resized";
      setResult({ output: createPdfOutput(bytes, source.file.name, suffix), source });
    } catch {
      setError(messages["Something went wrong. Try again."]);
    } finally {
      setIsProcessing(false);
    }
  }

  function renderMarginRows(margins: DisplayMargins, onChange: (margins: DisplayMargins) => void) {
    return sides.map(function renderSide([side, label]) {
      return (
        <ToolNumberRow
          key={side}
          label={messages[label]}
          unit="mm"
          min={0}
          max={500}
          value={margins[side]}
          onChange={function changeSide(value) {
            onChange({ ...margins, [side]: value });
            setResult(undefined);
          }}
        />
      );
    });
  }

  return (
    <div className="flex flex-col gap-6 pb-24">
      <PdfSourceSection messages={messages} pdf={pdf} disabled={isProcessing} />
      {source ? (
        <>
          <IosSegmentedControl
            label={messages.Mode}
            value={mode}
            options={[
              { value: "crop", label: messages.Crop },
              { value: "margins", label: messages["Add Margins"] },
              { value: "resize", label: messages.Resize },
            ]}
            onChange={changed(setMode)}
          />
          <IosListSection
            className="px-0"
            footer={
              pageIndexes ? (
                messages["Enter pages like 1-3, 5, 8-."]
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
          {mode === "crop" ? (
            <>
              {document && shownSize ? (
                <div className="flex flex-col gap-3">
                  <div className="mx-auto w-full max-w-sm">
                    <CropPreview
                      document={document}
                      pageNumber={shownIndex + 1}
                      label={formatMessage(messages["Page {number}"], { number: shownIndex + 1 })}
                      size={shownSize}
                      margins={trimEachPage ? noMargins : marginsToPoints(cropMargins)}
                      onChange={function changeCrop(margins) {
                        setCropMargins(marginsToMillimeters(margins));
                        setTrimEachPage(false);
                        setResult(undefined);
                      }}
                    />
                  </div>
                  <PageStepper
                    pageIndex={shownIndex}
                    pageCount={pageCount}
                    previousLabel={messages["Previous Page"]}
                    nextLabel={messages["Next Page"]}
                    status={formatMessage(messages["Page {number} of {count}"], {
                      count: pageCount,
                      number: shownIndex + 1,
                    })}
                    onChange={setPreviewIndex}
                  />
                </div>
              ) : null}
              <IosListSection
                className="px-0"
                header={messages.Options}
                footer={
                  trimEachPage
                    ? messages["Detection measures each page when you apply the crop."]
                    : messages[
                        "Drag across the page to choose the area to keep, or enter margins. Cropping hides the edges without deleting them."
                      ]
                }
              >
                <IosSwitchRow
                  label={messages["Trim Each Page Separately"]}
                  checked={trimEachPage}
                  onCheckedChange={changed(setTrimEachPage)}
                />
                {trimEachPage ? null : renderMarginRows(cropMargins, setCropMargins)}
              </IosListSection>
              {trimEachPage ? null : (
                <button
                  type="button"
                  disabled={!document}
                  className={cn(iosChipButtonClassName, "h-9 self-start")}
                  onClick={function detect() {
                    void detectShownPage();
                  }}
                >
                  {messages["Detect White Space"]}
                </button>
              )}
            </>
          ) : null}
          {mode === "margins" ? (
            <IosListSection
              className="px-0"
              header={messages.Options}
              footer={
                messages[
                  "With mirroring, the left margin of odd pages becomes the right margin of even pages, so a binding margin stays inside."
                ]
              }
            >
              {renderMarginRows(addedMargins, setAddedMargins)}
              <IosSwitchRow
                label={messages["Mirror on Facing Pages"]}
                checked={mirror}
                onCheckedChange={changed(setMirror)}
              />
            </IosListSection>
          ) : null}
          {mode === "resize" ? (
            <IosListSection
              className="px-0"
              header={messages.Options}
              footer={
                messages[
                  "Fit keeps all content with blank bands. Fill covers the paper and trims what overflows."
                ]
              }
            >
              <ToolSelectRow<TargetPaper>
                label={messages["Paper Size"]}
                value={paper}
                options={[
                  { value: "A4", label: "A4" },
                  { value: "A5", label: "A5" },
                  { value: "A3", label: "A3" },
                  { value: "Letter", label: messages.Letter },
                  { value: "Legal", label: messages.Legal },
                  { value: "custom", label: messages.Custom },
                ]}
                onChange={changed(setPaper)}
              />
              {paper === "custom" ? (
                <>
                  <ToolNumberRow
                    label={messages.Width}
                    unit="mm"
                    min={10}
                    max={5000}
                    value={customSize.width}
                    onChange={function changeWidth(width) {
                      setCustomSize({ ...customSize, width });
                      setResult(undefined);
                    }}
                  />
                  <ToolNumberRow
                    label={messages.Height}
                    unit="mm"
                    min={10}
                    max={5000}
                    value={customSize.height}
                    onChange={function changeHeight(height) {
                      setCustomSize({ ...customSize, height });
                      setResult(undefined);
                    }}
                  />
                </>
              ) : null}
              <li className="px-4 py-2">
                <IosSegmentedControl
                  label={messages.Scaling}
                  value={scaling}
                  options={[
                    { value: "fit", label: messages.Fit },
                    { value: "fill", label: messages.Fill },
                  ]}
                  onChange={changed(setScaling)}
                />
              </li>
              <IosSwitchRow
                label={messages["Match Page Orientation"]}
                checked={matchOrientation}
                onCheckedChange={changed(setMatchOrientation)}
              />
            </IosListSection>
          ) : null}
          {error ? (
            <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
              {error}
            </Text>
          ) : null}
          {output ? (
            <>
              <PdfResultSection
                heading={messages.Result}
                downloadLabel={messages.Download}
                name={output.name}
                size={output.blob.size}
                onDownload={function download() {
                  downloadPdfOutput(output);
                }}
              />
              <PdfOutputPreview
                bytes={output.bytes}
                heading={messages.Preview}
                pageLabel={function labelPage(pageNumber) {
                  return formatMessage(messages["Page {number}"], { number: pageNumber });
                }}
              />
            </>
          ) : null}
          <IosFloatingActionBar>
            <button
              type="button"
              disabled={isProcessing || !pageIndexes || pageIndexes.length === 0}
              className={cn(iosFilledButtonClassName, "pointer-events-auto w-full max-w-sm")}
              onClick={function startApplying() {
                void apply();
              }}
            >
              {isProcessing ? messages["Processing…"] : messages.Apply}
            </button>
          </IosFloatingActionBar>
        </>
      ) : null}
    </div>
  );
}
