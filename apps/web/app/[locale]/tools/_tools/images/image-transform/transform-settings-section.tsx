"use client";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ImageTransformMessageKey } from "./image-transform-messages";
import type { TransformSettings } from "./transform-settings";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolColorRow } from "../../../../../../components/tools/tool-color-row";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { batchOutputFormats } from "../batch-shared/output-format";
import { OutputFormatRows } from "../batch-shared/output-format-rows";
import { AnchorPicker } from "./anchor-picker";
import {
  cropRatios,
  rotations,
  type Anchor,
  type CropRatio,
  type RatioFit,
} from "./transform-geometry";

const anchorLabelKeys = {
  "top-left": "Top left",
  top: "Top",
  "top-right": "Top right",
  left: "Left",
  center: "Center",
  right: "Right",
  "bottom-left": "Bottom left",
  bottom: "Bottom",
  "bottom-right": "Bottom right",
} as const satisfies Record<Anchor, ImageTransformMessageKey>;

const ratioFitLabelKeys = {
  crop: "Crop",
  pad: "Pad",
} as const satisfies Record<RatioFit, ImageTransformMessageKey>;

function formatPixels(value: number) {
  return `${value} px`;
}

interface TransformSettingsSectionProps {
  messages: ToolMessages<ImageTransformMessageKey>;
  onChange: (patch: Partial<TransformSettings>) => void;
  settings: TransformSettings;
}

function getRatioLabel(ratio: CropRatio, messages: ToolMessages<ImageTransformMessageKey>) {
  if (ratio === "original") return messages.Original;
  if (ratio === "custom") return messages.Custom;
  return ratio;
}

/** Rotation, flips, ratio cropping or padding, frame, and output format for every image. */
export function TransformSettingsSection({
  messages,
  onChange,
  settings,
}: TransformSettingsSectionProps) {
  const hasRatio = settings.ratio !== "original";
  const usesFill = settings.border > 0 || (hasRatio && settings.ratioFit === "pad");

  return (
    <div className="flex flex-col gap-4">
      <IosListSection className="px-0" header={messages["Rotate and Flip"]}>
        <li className="px-4 py-2.5">
          <IosSegmentedControl
            label={messages.Rotation}
            value={String(settings.rotation)}
            options={rotations.map(function createOption(rotation) {
              return { value: String(rotation), label: `${rotation}°` };
            })}
            onChange={function changeRotation(value) {
              const rotation = rotations.find(function matches(candidate) {
                return String(candidate) === value;
              });
              if (rotation !== undefined) onChange({ rotation });
            }}
          />
        </li>
        <IosSwitchRow
          label={messages["Flip horizontally"]}
          checked={settings.flipHorizontal}
          onCheckedChange={function changeFlip(flipHorizontal) {
            onChange({ flipHorizontal });
          }}
        />
        <IosSwitchRow
          label={messages["Flip vertically"]}
          checked={settings.flipVertical}
          onCheckedChange={function changeFlip(flipVertical) {
            onChange({ flipVertical });
          }}
        />
      </IosListSection>
      <IosListSection className="px-0" header={messages.Proportions}>
        <ToolSelectRow
          label={messages.Ratio}
          value={settings.ratio}
          options={cropRatios.map(function createOption(ratio) {
            return { value: ratio, label: getRatioLabel(ratio, messages) };
          })}
          onChange={function changeRatio(ratio) {
            onChange({ ratio });
          }}
        />
        {settings.ratio === "custom" ? (
          <>
            <ToolNumberRow
              label={messages["Ratio width"]}
              min={1}
              value={settings.customRatioWidth}
              onChange={function changeRatioWidth(customRatioWidth) {
                onChange({ customRatioWidth });
              }}
            />
            <ToolNumberRow
              label={messages["Ratio height"]}
              min={1}
              value={settings.customRatioHeight}
              onChange={function changeRatioHeight(customRatioHeight) {
                onChange({ customRatioHeight });
              }}
            />
          </>
        ) : null}
        {hasRatio ? (
          <>
            <li className="px-4 py-2.5">
              <IosSegmentedControl
                label={messages["Fit to ratio"]}
                value={settings.ratioFit}
                options={(["crop", "pad"] as const).map(function createOption(ratioFit) {
                  return { value: ratioFit, label: messages[ratioFitLabelKeys[ratioFit]] };
                })}
                onChange={function changeFit(ratioFit) {
                  onChange({ ratioFit });
                }}
              />
            </li>
            <AnchorPicker
              label={settings.ratioFit === "crop" ? messages.Keep : messages.Position}
              value={settings.anchor}
              anchorLabels={{
                "top-left": messages[anchorLabelKeys["top-left"]],
                top: messages[anchorLabelKeys.top],
                "top-right": messages[anchorLabelKeys["top-right"]],
                left: messages[anchorLabelKeys.left],
                center: messages[anchorLabelKeys.center],
                right: messages[anchorLabelKeys.right],
                "bottom-left": messages[anchorLabelKeys["bottom-left"]],
                bottom: messages[anchorLabelKeys.bottom],
                "bottom-right": messages[anchorLabelKeys["bottom-right"]],
              }}
              onChange={function changeAnchor(anchor) {
                onChange({ anchor });
              }}
            />
          </>
        ) : null}
      </IosListSection>
      <IosListSection className="px-0" header={messages.Frame}>
        <ToolSliderRow
          label={messages.Border}
          min={0}
          max={200}
          value={settings.border}
          formatValue={formatPixels}
          onChange={function changeBorder(border) {
            onChange({ border });
          }}
        />
        {usesFill ? (
          <>
            <IosSwitchRow
              label={messages.Transparent}
              checked={settings.transparentFill}
              onCheckedChange={function changeTransparent(transparentFill) {
                onChange({ transparentFill });
              }}
            />
            {settings.transparentFill ? null : (
              <ToolColorRow
                label={messages.Color}
                value={settings.fillColor}
                onChange={function changeColor(fillColor) {
                  onChange({ fillColor });
                }}
              />
            )}
          </>
        ) : null}
      </IosListSection>
      <IosListSection className="px-0" header={messages.Output}>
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
