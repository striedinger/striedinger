"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { DpiCalculatorMessageKey } from "./dpi-calculator-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { toolRowClassName } from "../../../../../../components/tools/tool-row-styles";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { roundTo } from "../shared/color";
import {
  commonDpiValues,
  getEffectiveDpi,
  getPaperSize,
  getPrintQuality,
  lengthToPixels,
  lengthUnits,
  paperSizes,
  pixelsToLength,
  type LengthUnit,
  type PaperSizeId,
  type PrintQuality,
} from "./dpi";

interface DpiCalculatorProps {
  readonly messages: ToolMessages<DpiCalculatorMessageKey>;
}

const qualityLabels = {
  excellent: "Excellent",
  good: "Good",
  fair: "Fair",
  poor: "Poor",
} as const satisfies Record<PrintQuality, DpiCalculatorMessageKey>;

const qualityStatuses = {
  excellent: "positive",
  good: "positive",
  fair: "warning",
  poor: "negative",
} as const satisfies Record<PrintQuality, string>;

const unitDecimals = {
  in: 2,
  cm: 2,
  mm: 1,
} as const satisfies Record<LengthUnit, number>;

function isPositive(value: number) {
  return Number.isFinite(value) && value > 0;
}

function formatLengthPair(width: number, height: number, unit: LengthUnit) {
  const decimals = unitDecimals[unit];
  return `${String(roundTo(width, decimals))} × ${String(roundTo(height, decimals))} ${unit}`;
}

function formatPixelPair(width: number, height: number) {
  return `${String(width)} × ${String(height)} px`;
}

function formatDpi(dpi: number) {
  return `${String(roundTo(dpi, 1))} DPI`;
}

export function DpiCalculator({ messages }: DpiCalculatorProps): React.JSX.Element {
  const [pixelWidth, setPixelWidth] = useState(3000);
  const [pixelHeight, setPixelHeight] = useState(2000);
  const [dpi, setDpi] = useState(300);
  const [printUnit, setPrintUnit] = useState<LengthUnit>("in");
  const [printWidth, setPrintWidth] = useState(8);
  const [printHeight, setPrintHeight] = useState(10);
  const [printDpi, setPrintDpi] = useState(300);
  const [paperId, setPaperId] = useState<PaperSizeId>("a4");
  const imageValid = isPositive(pixelWidth) && isPositive(pixelHeight);
  const printValid = isPositive(printWidth) && isPositive(printHeight) && isPositive(printDpi);
  const paper = getPaperSize(paperId);
  const requiredWidth = printValid ? lengthToPixels(printWidth, printUnit, printDpi) : 0;
  const requiredHeight = printValid ? lengthToPixels(printHeight, printUnit, printDpi) : 0;
  const paperDpi = imageValid
    ? getEffectiveDpi(pixelWidth, pixelHeight, paper.width, paper.height, paper.unit)
    : 0;

  function renderQualityRow(label: string, resolution: number) {
    const quality = getPrintQuality(resolution);
    return (
      <IosValueRow
        label={label}
        value={`${messages[qualityLabels[quality]]} · ${formatDpi(resolution)}`}
        status={qualityStatuses[quality]}
      />
    );
  }

  function renderPrintSizeRow(resolution: number) {
    return (
      <IosValueRow
        key={resolution}
        label={formatMessage(messages["At {dpi} DPI"], { dpi: resolution })}
        value={`${formatLengthPair(
          pixelsToLength(pixelWidth, resolution, "in"),
          pixelsToLength(pixelHeight, resolution, "in"),
          "in",
        )} · ${formatLengthPair(
          pixelsToLength(pixelWidth, resolution, "cm"),
          pixelsToLength(pixelHeight, resolution, "cm"),
          "cm",
        )}`}
      />
    );
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="flex flex-col gap-6">
        <IosListSection className="px-0" header={messages.Image}>
          <ToolNumberRow
            label={messages.Width}
            unit="px"
            min={0}
            value={pixelWidth}
            onChange={setPixelWidth}
          />
          <ToolNumberRow
            label={messages.Height}
            unit="px"
            min={0}
            value={pixelHeight}
            onChange={setPixelHeight}
          />
          <ToolNumberRow
            label={messages.Resolution}
            unit="DPI"
            min={1}
            value={dpi}
            onChange={setDpi}
          />
          <li className={cn(toolRowClassName, "flex-wrap justify-start gap-2 py-2.5")}>
            {commonDpiValues.map(function renderDpiChip(value) {
              return (
                <button
                  key={value}
                  type="button"
                  aria-pressed={value === dpi}
                  className={cn(
                    iosChipButtonClassName,
                    "tabular-nums aria-pressed:bg-ios-tint aria-pressed:text-white",
                  )}
                  onClick={function chooseDpi() {
                    setDpi(value);
                  }}
                >
                  {value}
                </button>
              );
            })}
          </li>
        </IosListSection>
        {imageValid && isPositive(dpi) ? (
          <IosListSection
            className="px-0"
            header={formatMessage(messages["Print size at {dpi} DPI"], { dpi: roundTo(dpi, 2) })}
          >
            {lengthUnits.map(function renderLength(unit) {
              return (
                <ToolCopyValueRow
                  key={unit}
                  label={unit}
                  value={formatLengthPair(
                    pixelsToLength(pixelWidth, dpi, unit),
                    pixelsToLength(pixelHeight, dpi, unit),
                    unit,
                  )}
                  copyLabel={messages.Copy}
                  copiedLabel={messages.Copied}
                />
              );
            })}
            {renderQualityRow(messages.Quality, dpi)}
          </IosListSection>
        ) : (
          <Text as="p" className="px-5 text-ios-footnote text-ios-red">
            {messages["Enter sizes greater than zero."]}
          </Text>
        )}
        {imageValid ? (
          <IosListSection className="px-0" header={messages["Print size"]}>
            {[150, 300].map(function mapRenderPrintSizeRow(entryValue) {
              return renderPrintSizeRow(entryValue);
            })}
          </IosListSection>
        ) : null}
      </div>
      <div className="flex flex-col gap-6">
        <IosListSection className="px-0" header={messages["Pixels for a print"]}>
          <li className={toolRowClassName}>
            <IosSegmentedControl
              className="w-full"
              label={messages.Unit}
              value={printUnit}
              options={lengthUnits.map(function createUnitOption(unit) {
                return { value: unit, label: unit };
              })}
              onChange={setPrintUnit}
            />
          </li>
          <ToolNumberRow
            label={messages["Print width"]}
            unit={printUnit}
            min={0}
            value={printWidth}
            onChange={setPrintWidth}
          />
          <ToolNumberRow
            label={messages["Print height"]}
            unit={printUnit}
            min={0}
            value={printHeight}
            onChange={setPrintHeight}
          />
          <ToolNumberRow
            label={messages.Resolution}
            unit="DPI"
            min={1}
            value={printDpi}
            onChange={setPrintDpi}
          />
          {printValid ? (
            <>
              <ToolCopyValueRow
                label={messages["Pixels needed"]}
                value={formatPixelPair(requiredWidth, requiredHeight)}
                copyLabel={messages.Copy}
                copiedLabel={messages.Copied}
              />
              <IosValueRow
                label={messages.Megapixels}
                value={`${String(roundTo((requiredWidth * requiredHeight) / 1_000_000, 2))} MP`}
              />
            </>
          ) : null}
        </IosListSection>
        <IosListSection
          className="px-0"
          header={messages["Paper sizes"]}
          footer={
            messages[
              "300 DPI looks sharp up close, 200 DPI holds up in hand, and 150 DPI suits posters seen from a step back."
            ]
          }
        >
          <ToolSelectRow
            label={messages.Paper}
            value={paperId}
            options={paperSizes.map(function createPaperOption(entry) {
              return { value: entry.id, label: entry.name };
            })}
            onChange={setPaperId}
          />
          <IosValueRow
            label={messages["Paper size"]}
            value={formatLengthPair(paper.width, paper.height, paper.unit)}
          />
          {[150, 300].map(function renderPaperPixels(resolution) {
            return (
              <ToolCopyValueRow
                key={resolution}
                label={formatMessage(messages["At {dpi} DPI"], { dpi: resolution })}
                value={formatPixelPair(
                  lengthToPixels(paper.width, paper.unit, resolution),
                  lengthToPixels(paper.height, paper.unit, resolution),
                )}
                copyLabel={messages.Copy}
                copiedLabel={messages.Copied}
              />
            );
          })}
          {imageValid ? renderQualityRow(messages["Your image on this paper"], paperDpi) : null}
        </IosListSection>
      </div>
    </div>
  );
}
