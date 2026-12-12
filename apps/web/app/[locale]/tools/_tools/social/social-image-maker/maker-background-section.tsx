"use client";
import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { SocialDesign } from "./social-design";
import type { SocialImageMakerMessageKey } from "./social-image-maker-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { ToolColorRow } from "../../../../../../components/tools/tool-color-row";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { formatPercent } from "../shared/format-percent";
import { gradientPresets } from "./social-design";

interface MakerBackgroundSectionProps {
  readonly design: SocialDesign;
  readonly hasImage: boolean;
  readonly messages: ToolMessages<SocialImageMakerMessageKey>;
  readonly onChange: (changes: Partial<SocialDesign>) => void;
  readonly onImage: (file: File) => void;
}

export function MakerBackgroundSection({
  design,
  hasImage,
  messages,
  onChange,
  onImage,
}: MakerBackgroundSectionProps): React.JSX.Element {
  return (
    <IosListSection className="px-0" header={messages.Background}>
      <li className="px-4 py-2.5">
        <IosSegmentedControl
          label={messages.Background}
          value={design.backgroundKind}
          options={[
            { value: "solid", label: messages.Solid },
            { value: "gradient", label: messages.Gradient },
            { value: "image", label: messages.Image },
          ]}
          onChange={function updateKind(backgroundKind) {
            onChange({ backgroundKind });
          }}
        />
      </li>
      {design.backgroundKind === "gradient" ? (
        <li className="grid grid-cols-5 gap-2 px-4 py-3">
          {gradientPresets.map(function renderGradient(preset, index) {
            const isSelected = preset.id === design.gradientId;
            return (
              <button
                key={preset.id}
                type="button"
                aria-pressed={isSelected}
                aria-label={formatMessage(messages["Gradient {index}"], { index: index + 1 })}
                className={cn(
                  "aspect-square rounded-ios-md outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/60 active:scale-95 motion-reduce:transition-none",
                  isSelected
                    ? "ring-3 ring-ios-tint ring-offset-2 ring-offset-ios-grouped-cell"
                    : "ring-1 ring-ios-separator",
                )}
                style={{
                  backgroundImage: `linear-gradient(${preset.angle}deg, ${preset.stops.join(", ")})`,
                }}
                onClick={function selectGradient() {
                  onChange({ gradientId: preset.id });
                }}
              />
            );
          })}
        </li>
      ) : null}
      {design.backgroundKind === "image" ? (
        <>
          <li className="flex min-h-11 items-center px-4 py-2">
            <ToolFileButton
              accept="image/*"
              label={messages["Choose Image"]}
              onFiles={function chooseImage(files) {
                const [file] = files;
                if (file) onImage(file);
              }}
            />
          </li>
          {hasImage ? (
            <>
              <ToolSelectRow
                label={messages.Fit}
                value={design.imageFit}
                options={[
                  { value: "cover", label: messages["Fill Frame"] },
                  { value: "contain", label: messages["Show Whole Image"] },
                ]}
                onChange={function updateFit(imageFit) {
                  onChange({ imageFit });
                }}
              />
              <ToolSliderRow
                label={messages["Horizontal Position"]}
                min={0}
                max={1}
                step={0.01}
                value={design.imageFocusX}
                formatValue={formatPercent}
                onChange={function updateFocusX(imageFocusX) {
                  onChange({ imageFocusX });
                }}
              />
              <ToolSliderRow
                label={messages["Vertical Position"]}
                min={0}
                max={1}
                step={0.01}
                value={design.imageFocusY}
                formatValue={formatPercent}
                onChange={function updateFocusY(imageFocusY) {
                  onChange({ imageFocusY });
                }}
              />
              <ToolSliderRow
                label={messages.Blur}
                min={0}
                max={40}
                value={design.imageBlur}
                onChange={function updateBlur(imageBlur) {
                  onChange({ imageBlur });
                }}
              />
              <ToolSliderRow
                label={messages.Dim}
                min={0}
                max={0.8}
                step={0.01}
                value={design.imageDim}
                formatValue={formatPercent}
                onChange={function updateDim(imageDim) {
                  onChange({ imageDim });
                }}
              />
            </>
          ) : null}
        </>
      ) : null}
      {design.backgroundKind === "gradient" ? null : (
        <ToolColorRow
          label={messages.Color}
          value={design.backgroundColor}
          onChange={function updateColor(backgroundColor) {
            onChange({ backgroundColor });
          }}
        />
      )}
    </IosListSection>
  );
}
