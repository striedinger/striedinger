"use client";
import type * as React from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { FontId, SocialDesign, TextAlign, VerticalPosition } from "./social-design";
import type { SocialImageMakerMessageKey } from "./social-image-maker-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolColorRow } from "../../../../../../components/tools/tool-color-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { formatPercent } from "../shared/format-percent";
import { fontIds } from "./social-design";

interface MakerTextSectionProps {
  readonly design: SocialDesign;
  readonly messages: ToolMessages<SocialImageMakerMessageKey>;
  readonly onChange: (changes: Partial<SocialDesign>) => void;
}

const fontLabelKeys = {
  system: "System",
  serif: "Serif",
  rounded: "Rounded",
  mono: "Monospace",
  condensed: "Condensed",
} as const satisfies Record<FontId, SocialImageMakerMessageKey>;

const weights = [
  ["400", "Regular"],
  ["500", "Medium"],
  ["600", "Semibold"],
  ["700", "Bold"],
  ["800", "Heavy"],
  ["900", "Black"],
] as const satisfies readonly (readonly [string, SocialImageMakerMessageKey])[];

const fieldClassName =
  "block w-full resize-none bg-transparent px-4 py-3 text-ios-body text-ios-label caret-ios-tint outline-none placeholder:text-ios-tertiary-label";

export function MakerTextSection({
  design,
  messages,
  onChange,
}: MakerTextSectionProps): React.JSX.Element {
  return (
    <IosListSection className="px-0" header={messages.Text}>
      <li className="relative after:absolute after:right-0 after:bottom-0 after:left-4 after:h-px after:scale-y-50 after:bg-ios-separator">
        <textarea
          aria-label={messages.Headline}
          rows={2}
          value={design.headline}
          placeholder={messages["Your headline here"]}
          className={`${fieldClassName} font-semibold`}
          onChange={function updateHeadline(event: {
            readonly currentTarget: { readonly value: string };
          }) {
            onChange({ headline: event.currentTarget.value });
          }}
        />
      </li>
      <li className="relative after:absolute after:right-0 after:bottom-0 after:left-4 after:h-px after:scale-y-50 after:bg-ios-separator">
        <textarea
          aria-label={messages.Subtitle}
          rows={2}
          value={design.subtitle}
          placeholder={messages["Add a short supporting line"]}
          className={fieldClassName}
          onChange={function updateSubtitle(event: {
            readonly currentTarget: { readonly value: string };
          }) {
            onChange({ subtitle: event.currentTarget.value });
          }}
        />
      </li>
      <ToolSelectRow
        label={messages.Font}
        value={design.font}
        options={fontIds.map(function toOption(value) {
          return { value, label: messages[fontLabelKeys[value]] };
        })}
        onChange={function updateFont(font) {
          onChange({ font });
        }}
      />
      <ToolSelectRow
        label={messages.Weight}
        value={String(design.weight)}
        options={weights.map(function toOption([value, labelKey]) {
          return { value, label: messages[labelKey] };
        })}
        onChange={function updateWeight(weight) {
          onChange({ weight: Number(weight) });
        }}
      />
      <IosSwitchRow
        label={messages["Fit Text Automatically"]}
        checked={design.autoFit}
        onCheckedChange={function updateAutoFit(autoFit) {
          onChange({ autoFit });
        }}
      />
      <ToolSliderRow
        label={messages["Text Size"]}
        min={0.4}
        max={1.6}
        step={0.05}
        value={design.textScale}
        formatValue={formatPercent}
        onChange={function updateScale(textScale) {
          onChange({ textScale });
        }}
      />
      <ToolColorRow
        label={messages["Text Color"]}
        value={design.textColor}
        onChange={function updateColor(textColor) {
          onChange({ textColor });
        }}
      />
      <li className="flex flex-col gap-2 px-4 py-2.5">
        <IosSegmentedControl
          label={messages.Alignment}
          value={design.align}
          options={
            [
              { value: "left", label: messages.Left },
              { value: "center", label: messages.Center },
              { value: "right", label: messages.Right },
            ] satisfies { readonly value: TextAlign; readonly label: string }[]
          }
          onChange={function updateAlign(align) {
            onChange({ align });
          }}
        />
        <IosSegmentedControl
          label={messages["Text Position"]}
          value={design.vertical}
          options={
            [
              { value: "top", label: messages.Top },
              { value: "middle", label: messages.Middle },
              { value: "bottom", label: messages.Bottom },
            ] satisfies { readonly value: VerticalPosition; readonly label: string }[]
          }
          onChange={function updateVertical(vertical) {
            onChange({ vertical });
          }}
        />
      </li>
      <IosSwitchRow
        label={messages.Shadow}
        checked={design.shadow}
        onCheckedChange={function updateShadow(shadow) {
          onChange({ shadow });
        }}
      />
    </IosListSection>
  );
}
