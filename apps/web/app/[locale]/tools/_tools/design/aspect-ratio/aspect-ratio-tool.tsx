"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { AspectRatioMessageKey } from "./aspect-ratio-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { toolRowClassName } from "../../../../../../components/tools/tool-row-styles";
import { roundTo } from "../shared/color";
import {
  commonRatios,
  commonResolutions,
  findNearestCommonRatio,
  formatRatio,
  getDecimalRatio,
  getMegapixels,
  getOrientation,
  getScreenDensity,
  isValidSize,
  scaleToHeight,
  scaleToWidth,
  simplifyRatio,
  type Orientation,
} from "./aspect-ratio";
import { RatioPreview } from "./ratio-preview";

interface AspectRatioToolProps {
  readonly messages: ToolMessages<AspectRatioMessageKey>;
}

type ScaleTarget = "width" | "height";

const orientationLabels = {
  landscape: "Landscape",
  portrait: "Portrait",
  square: "Square",
} as const satisfies Record<Orientation, AspectRatioMessageKey>;

function formatSize(width: number, height: number) {
  return `${String(width)} × ${String(height)}`;
}

function formatInches(inches: number) {
  return `${String(roundTo(inches, 2))} in · ${String(roundTo(inches * 2.54, 1))} cm`;
}

export function AspectRatioTool({ messages }: AspectRatioToolProps): React.JSX.Element {
  const [width, setWidth] = useState(1920);
  const [height, setHeight] = useState(1080);
  const [scaleTarget, setScaleTarget] = useState<ScaleTarget>("width");
  const [scaleValue, setScaleValue] = useState(1280);
  const [diagonal, setDiagonal] = useState(27);
  const valid = isValidSize(width, height);
  const ratio = valid ? simplifyRatio(width, height) : { width: 16, height: 9 };
  const ratioText = formatRatio(ratio);
  const nearest = valid ? findNearestCommonRatio(width, height) : undefined;
  const scaled =
    scaleTarget === "width" ? scaleToWidth(ratio, scaleValue) : scaleToHeight(ratio, scaleValue);
  const scaledValid = isValidSize(scaled.width, scaled.height);
  const density =
    valid && Number.isFinite(diagonal) && diagonal > 0
      ? getScreenDensity(width, height, diagonal)
      : undefined;

  function applyRatio(nextRatio: { readonly height: number; readonly width: number }) {
    const baseWidth = isValidSize(width, 1) ? width : 1920;
    setWidth(baseWidth);
    setHeight(scaleToWidth(nextRatio, baseWidth).height);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="flex flex-col gap-6">
        <IosListSection
          className="px-0"
          header={messages.Dimensions}
          footer={
            <button
              type="button"
              className={cn(iosChipButtonClassName, "mt-1")}
              onClick={function swapSides() {
                setWidth(height);
                setHeight(width);
              }}
            >
              {messages.Swap}
            </button>
          }
        >
          <ToolNumberRow
            label={messages.Width}
            unit="px"
            min={0}
            value={width}
            onChange={setWidth}
          />
          <ToolNumberRow
            label={messages.Height}
            unit="px"
            min={0}
            value={height}
            onChange={setHeight}
          />
        </IosListSection>
        {valid ? (
          <IosListSection className="px-0" header={messages["Aspect ratio"]}>
            <ToolCopyValueRow
              label={messages["Aspect ratio"]}
              value={ratioText}
              copyLabel={messages.Copy}
              copiedLabel={messages.Copied}
            />
            <ToolCopyValueRow
              label={messages.Decimal}
              value={String(getDecimalRatio(width, height))}
              copyLabel={messages.Copy}
              copiedLabel={messages.Copied}
            />
            <IosValueRow
              label={messages["Closest common ratio"]}
              value={nearest ? formatRatio(nearest) : "—"}
            />
            <IosValueRow
              label={messages.Orientation}
              value={messages[orientationLabels[getOrientation(width, height)]]}
            />
            <IosValueRow
              label={messages.Megapixels}
              value={`${String(getMegapixels(width, height))} MP`}
            />
          </IosListSection>
        ) : (
          <Text as="p" className="px-5 text-ios-footnote text-ios-red">
            {messages["Enter a width and height greater than zero."]}
          </Text>
        )}
        <section className="flex flex-col gap-2" aria-label={messages["Common ratios"]}>
          <Text
            as="h2"
            className="px-5 text-ios-subheadline font-semibold text-ios-secondary-label"
          >
            {messages["Common ratios"]}
          </Text>
          <div className="flex flex-wrap gap-2">
            {commonRatios.map(function renderRatio(commonRatio) {
              const label = formatRatio(commonRatio);
              return (
                <button
                  key={label}
                  type="button"
                  aria-pressed={valid && label === ratioText}
                  className={cn(
                    iosChipButtonClassName,
                    "tabular-nums aria-pressed:bg-ios-tint aria-pressed:text-white",
                  )}
                  onClick={function chooseRatio() {
                    applyRatio(commonRatio);
                  }}
                >
                  {label}
                </button>
              );
            })}
          </div>
          <Text as="p" className="px-5 text-ios-footnote text-ios-secondary-label">
            {messages["Tap a ratio to keep the width and change the height."]}
          </Text>
        </section>
        <IosListSection className="px-0" header={messages.Scale}>
          <li className={toolRowClassName}>
            <IosSegmentedControl
              className="w-full"
              label={messages["Scale to"]}
              value={scaleTarget}
              options={[
                { value: "width", label: messages["New width"] },
                { value: "height", label: messages["New height"] },
              ]}
              onChange={setScaleTarget}
            />
          </li>
          <ToolNumberRow
            label={scaleTarget === "width" ? messages["New width"] : messages["New height"]}
            unit="px"
            min={0}
            value={scaleValue}
            onChange={setScaleValue}
          />
          {scaledValid ? (
            <ToolCopyValueRow
              label={messages["Scaled size"]}
              value={formatSize(scaled.width, scaled.height)}
              copyLabel={messages.Copy}
              copiedLabel={messages.Copied}
            />
          ) : null}
        </IosListSection>
      </div>
      <div className="flex flex-col gap-6">
        <section aria-label={messages.Preview}>
          <RatioPreview
            width={valid ? width : 16}
            height={valid ? height : 9}
            label={valid ? ratioText : "—"}
          />
        </section>
        <IosListSection className="px-0" header={messages["Pixel density"]}>
          <ToolNumberRow
            label={messages["Screen diagonal"]}
            unit="in"
            min={0}
            value={diagonal}
            onChange={setDiagonal}
          />
          {density ? (
            <>
              <IosValueRow
                label={messages["Pixels per inch"]}
                value={`${String(roundTo(density.pixelsPerInch, 1))} PPI`}
              />
              <IosValueRow
                label={messages["Dot pitch"]}
                value={`${String(roundTo(density.dotPitchMillimeters, 4))} mm`}
              />
              <IosValueRow
                label={messages["Physical width"]}
                value={formatInches(density.widthInches)}
              />
              <IosValueRow
                label={messages["Physical height"]}
                value={formatInches(density.heightInches)}
              />
            </>
          ) : null}
        </IosListSection>
        <IosListSection
          className="px-0"
          header={messages["Common resolutions"]}
          footer={messages["Tap a resolution to use it."]}
        >
          {commonResolutions.map(function renderResolution(resolution) {
            return (
              <li key={resolution.name} className={cn(toolRowClassName, "p-0")}>
                <button
                  type="button"
                  className="flex min-h-11 w-full items-center justify-between gap-4 px-4 py-1.5 text-left outline-none focus-visible:bg-ios-grouped-cell-pressed active:bg-ios-grouped-cell-pressed"
                  onClick={function chooseResolution() {
                    setWidth(resolution.width);
                    setHeight(resolution.height);
                  }}
                >
                  <Text as="span" className="text-ios-body text-ios-label">
                    {resolution.name}
                  </Text>
                  <Text as="span" className="text-ios-body text-ios-secondary-label tabular-nums">
                    {`${formatSize(resolution.width, resolution.height)} · ${formatRatio(simplifyRatio(resolution.width, resolution.height))}`}
                  </Text>
                </button>
              </li>
            );
          })}
        </IosListSection>
      </div>
    </div>
  );
}
