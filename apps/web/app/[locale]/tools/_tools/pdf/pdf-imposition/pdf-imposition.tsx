"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PdfOutput } from "../documents-shared/pdf-output";
import type { PdfSource } from "../documents-shared/read-pdf-source";
import type { ImpositionOptions, SheetSize } from "./impose-pdf";
import type { PagesPerSheet, ReadingOrder } from "./imposition-layout";
import type { PdfImpositionMessageKey } from "./pdf-imposition-messages";

import { iosFilledButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosFloatingActionBar } from "../../../../../../components/ios/ios-floating-action-bar";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { isOneOf } from "../../../../../../lib/values";
import { createPdfOutput, downloadPdfOutput } from "../documents-shared/pdf-output";
import { PdfOutputPreview } from "../documents-shared/pdf-output-preview";
import { PdfResultSection } from "../documents-shared/pdf-result-section";
import { PdfSourceSection } from "../documents-shared/pdf-source-section";
import { millimetersToPoints } from "../documents-shared/units";
import { usePdfSource } from "../documents-shared/use-pdf-source";
import { pagesPerSheetOptions } from "./imposition-layout";

interface PdfImpositionProps {
  readonly messages: ToolMessages<PdfImpositionMessageKey>;
}

interface ImpositionResult {
  readonly output: PdfOutput;
  readonly sheetCount: number;
  readonly source: PdfSource;
}

export function PdfImposition({ messages }: PdfImpositionProps): React.JSX.Element {
  const pdf = usePdfSource();
  const source = pdf.source;
  const [mode, setMode] = useState<ImpositionOptions["mode"]>("n-up");
  const [pagesPerSheet, setPagesPerSheet] = useState<PagesPerSheet>(2);
  const [order, setOrder] = useState<ReadingOrder>("z");
  const [sheetSize, setSheetSize] = useState<SheetSize>("A4");
  const [landscape, setLandscape] = useState(true);
  const [margin, setMargin] = useState(5);
  const [gutter, setGutter] = useState(4);
  const [creep, setCreep] = useState(0);
  const [borders, setBorders] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<ImpositionResult>();
  const current = result && result.source === source ? result : undefined;

  function changed<Value>(update: (value: Value) => void) {
    return function applyChange(value: Value) {
      update(value);
      setResult(undefined);
    };
  }

  async function impose() {
    if (!source || isProcessing) return;
    setIsProcessing(true);
    setError("");
    try {
      const { imposePdf } = await import("./impose-pdf");
      const bytes = await imposePdf(source.bytes, {
        borders,
        creep: millimetersToPoints(Number.isFinite(creep) ? creep : 0),
        gutter: millimetersToPoints(Number.isFinite(gutter) ? gutter : 0),
        landscape,
        margin: millimetersToPoints(Number.isFinite(margin) ? margin : 0),
        mode,
        order,
        pagesPerSheet,
        sheetSize,
      });
      const { PDFDocument } = await import("pdf-lib");
      const sheetCount = (await PDFDocument.load(bytes)).getPageCount();
      setResult({
        output: createPdfOutput(
          bytes,
          source.file.name,
          mode === "booklet" ? "booklet" : `${pagesPerSheet}-up`,
        ),
        sheetCount,
        source,
      });
    } catch {
      setError(messages["Something went wrong. Try again."]);
    } finally {
      setIsProcessing(false);
    }
  }

  const sheetSizeOptions = [
    { value: "A4", label: "A4" },
    { value: "Letter", label: messages.Letter },
    { value: "A3", label: "A3" },
    { value: "auto", label: messages["Same as Pages"] },
  ] as const;

  return (
    <div className="flex flex-col gap-6 pb-24">
      <PdfSourceSection messages={messages} pdf={pdf} disabled={isProcessing} />
      {source ? (
        <>
          <IosSegmentedControl
            label={messages.Mode}
            value={mode}
            options={[
              { value: "n-up", label: messages["N-up"] },
              { value: "booklet", label: messages.Booklet },
            ]}
            onChange={changed(setMode)}
          />
          <IosListSection
            className="px-0"
            header={messages.Options}
            footer={
              mode === "booklet"
                ? messages[
                    "Print double-sided and flip on the short edge. Keep the sheets in order, fold the stack in half, and staple along the fold."
                  ]
                : messages["Pages stay vector, so text remains sharp and selectable."]
            }
          >
            {mode === "n-up" ? (
              <>
                <ToolSelectRow
                  label={messages["Pages per Sheet"]}
                  value={String(pagesPerSheet)}
                  options={pagesPerSheetOptions.map(function createOption(count) {
                    return { value: String(count), label: String(count) };
                  })}
                  onChange={function selectPagesPerSheet(value) {
                    const selected = Number(value);
                    if (isOneOf(pagesPerSheetOptions, selected)) setPagesPerSheet(selected);
                    setResult(undefined);
                  }}
                />
                <ToolSelectRow<ReadingOrder>
                  label={messages.Order}
                  value={order}
                  options={[
                    { value: "z", label: messages["Across, Then Down"] },
                    { value: "n", label: messages["Down, Then Across"] },
                  ]}
                  onChange={changed(setOrder)}
                />
              </>
            ) : null}
            <ToolSelectRow<SheetSize>
              label={messages["Sheet Size"]}
              value={sheetSize}
              options={sheetSizeOptions}
              onChange={changed(setSheetSize)}
            />
            {mode === "n-up" && sheetSize !== "auto" ? (
              <ToolSelectRow
                label={messages.Orientation}
                value={landscape ? "landscape" : "portrait"}
                options={[
                  { value: "portrait", label: messages.Portrait },
                  { value: "landscape", label: messages.Landscape },
                ]}
                onChange={function selectOrientation(value) {
                  setLandscape(value === "landscape");
                  setResult(undefined);
                }}
              />
            ) : null}
            <ToolNumberRow
              label={messages.Margins}
              unit="mm"
              min={0}
              max={50}
              value={margin}
              onChange={changed(setMargin)}
            />
            <ToolNumberRow
              label={messages.Gutter}
              unit="mm"
              min={0}
              max={50}
              value={gutter}
              onChange={changed(setGutter)}
            />
            {mode === "booklet" ? (
              <ToolNumberRow
                label={messages.Creep}
                unit="mm"
                min={0}
                max={10}
                step={0.1}
                value={creep}
                onChange={changed(setCreep)}
              />
            ) : null}
            <IosSwitchRow
              label={messages.Borders}
              checked={borders}
              onCheckedChange={changed(setBorders)}
            />
          </IosListSection>
          {mode === "booklet" ? (
            <Text className="-mt-4 px-5 text-ios-footnote text-ios-secondary-label">
              {
                messages[
                  "Creep moves pages on inner sheets toward the fold, so the trimmed edges of a thick booklet line up."
                ]
              }
            </Text>
          ) : null}
          {error ? (
            <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
              {error}
            </Text>
          ) : null}
          {current ? (
            <>
              <PdfResultSection
                heading={messages.Result}
                downloadLabel={messages.Download}
                name={current.output.name}
                size={current.output.blob.size}
                onDownload={function download() {
                  downloadPdfOutput(current.output);
                }}
              >
                <IosValueRow label={messages.Sheets} value={String(current.sheetCount)} />
              </PdfResultSection>
              <PdfOutputPreview
                bytes={current.output.bytes}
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
              disabled={isProcessing}
              className={cn(iosFilledButtonClassName, "pointer-events-auto w-full max-w-sm")}
              onClick={function startImposing() {
                void impose();
              }}
            >
              {isProcessing ? messages["Processing…"] : messages["Impose PDF"]}
            </button>
          </IosFloatingActionBar>
        </>
      ) : null}
    </div>
  );
}
