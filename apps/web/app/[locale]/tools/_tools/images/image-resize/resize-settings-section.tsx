"use client";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ImageResizeMessageKey } from "./image-resize-messages";
import type { ResizeSettings } from "./resize-settings";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolColorRow } from "../../../../../../components/tools/tool-color-row";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { batchOutputFormats } from "../batch-shared/output-format";
import { OutputFormatRows } from "../batch-shared/output-format-rows";
import { fitModes, resizeModes, type FitMode, type ResizeMode } from "./resize-geometry";

const modeLabelKeys = {
  pixels: "Pixels",
  percent: "Percentage",
  longest: "Longest Side",
  fit: "Fit in Box",
} as const satisfies Record<ResizeMode, ImageResizeMessageKey>;

const fitLabelKeys = {
  inside: "Scale to fit",
  contain: "Fit and pad",
  cover: "Fill and crop",
} as const satisfies Record<FitMode, ImageResizeMessageKey>;

function formatPercent(value: number) {
  return `${value}%`;
}

interface ResizeSettingsSectionProps {
  messages: ToolMessages<ImageResizeMessageKey>;
  onChange: (patch: Partial<ResizeSettings>) => void;
  /** The first image's aspect ratio, used to fill in the linked side while the ratio is locked. */
  referenceRatio: number;
  settings: ResizeSettings;
}

/** The resize mode with its size fields, upscaling, and the output format. */
export function ResizeSettingsSection({
  messages,
  onChange,
  referenceRatio,
  settings,
}: ResizeSettingsSectionProps) {
  const isLockedPixels = settings.mode === "pixels" && settings.lockAspect;

  function changeWidth(width: number) {
    if (!isLockedPixels) {
      onChange({ width });
      return;
    }
    onChange({
      height: Number.isFinite(width) ? Math.max(1, Math.round(width / referenceRatio)) : Number.NaN,
      lockedSide: "width",
      width,
    });
  }

  function changeHeight(height: number) {
    if (!isLockedPixels) {
      onChange({ height });
      return;
    }
    onChange({
      height,
      lockedSide: "height",
      width: Number.isFinite(height)
        ? Math.max(1, Math.round(height * referenceRatio))
        : Number.NaN,
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <IosSegmentedControl
        label={messages["Resize by"]}
        value={settings.mode}
        options={resizeModes.map(function createOption(mode) {
          return { value: mode, label: messages[modeLabelKeys[mode]] };
        })}
        onChange={function changeMode(mode) {
          onChange({ mode });
        }}
      />
      <IosListSection className="px-0" label={messages["Resize by"]}>
        {settings.mode === "pixels" || settings.mode === "fit" ? (
          <>
            <ToolNumberRow
              label={messages.Width}
              unit="px"
              min={1}
              step={1}
              value={settings.width}
              onChange={changeWidth}
            />
            <ToolNumberRow
              label={messages.Height}
              unit="px"
              min={1}
              step={1}
              value={settings.height}
              onChange={changeHeight}
            />
          </>
        ) : null}
        {settings.mode === "pixels" ? (
          <IosSwitchRow
            label={messages["Lock aspect ratio"]}
            checked={settings.lockAspect}
            onCheckedChange={function changeLock(lockAspect) {
              onChange({ lockAspect });
            }}
          />
        ) : null}
        {settings.mode === "percent" ? (
          <ToolSliderRow
            label={messages.Scale}
            min={1}
            max={400}
            value={settings.percent}
            formatValue={formatPercent}
            onChange={function changePercent(percent) {
              onChange({ percent });
            }}
          />
        ) : null}
        {settings.mode === "longest" ? (
          <ToolNumberRow
            label={messages["Longest Side"]}
            unit="px"
            min={1}
            step={1}
            value={settings.longestSide}
            onChange={function changeLongestSide(longestSide) {
              onChange({ longestSide });
            }}
          />
        ) : null}
        {settings.mode === "fit" ? (
          <ToolSelectRow
            label={messages.Fit}
            value={settings.fit}
            options={fitModes.map(function createOption(fit) {
              return { value: fit, label: messages[fitLabelKeys[fit]] };
            })}
            onChange={function changeFit(fit) {
              onChange({ fit });
            }}
          />
        ) : null}
        {settings.mode === "fit" && settings.fit === "contain" ? (
          <>
            <IosSwitchRow
              label={messages["Transparent padding"]}
              checked={settings.transparentBackground}
              onCheckedChange={function changeTransparent(transparentBackground) {
                onChange({ transparentBackground });
              }}
            />
            {settings.transparentBackground ? null : (
              <ToolColorRow
                label={messages.Background}
                value={settings.background}
                onChange={function changeBackground(background) {
                  onChange({ background });
                }}
              />
            )}
          </>
        ) : null}
        <IosSwitchRow
          label={messages["Enlarge smaller images"]}
          checked={settings.allowUpscale}
          onCheckedChange={function changeUpscale(allowUpscale) {
            onChange({ allowUpscale });
          }}
        />
      </IosListSection>
      <IosListSection
        className="px-0"
        header={messages.Output}
        footer={messages["Large reductions are downscaled in steps for sharp, smooth results."]}
      >
        <OutputFormatRows
          formats={batchOutputFormats}
          labels={{
            format: messages.Format,
            keep: messages["Same as original"],
            quality: messages.Quality,
          }}
          value={settings.format}
          quality={settings.quality}
          onFormatChange={function changeFormat(format) {
            onChange({ format });
          }}
          onQualityChange={function changeQuality(quality) {
            onChange({ quality });
          }}
        />
      </IosListSection>
    </div>
  );
}
