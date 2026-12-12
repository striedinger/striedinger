"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useId } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { TextAlignment } from "../editing-kit/text-layers";
import type { ImageTextMessageKey } from "./image-text-messages";
import type { CaptionSettings } from "./image-text-state";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolColorRow } from "../../../../../../components/tools/tool-color-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { formatPercent } from "../editing-kit/format-values";
import { createFontOptions } from "../editing-kit/text-font-options";

interface CaptionSettingsSectionProps {
  readonly messages: ToolMessages<ImageTextMessageKey>;
  readonly onChange: (settings: CaptionSettings) => void;
  readonly settings: CaptionSettings;
}

const segmentRowClassName =
  "relative flex items-center justify-between gap-4 px-4 py-2 not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator";

export function CaptionSettingsSection({
  messages,
  onChange,
  settings,
}: CaptionSettingsSectionProps): React.JSX.Element {
  const textId = useId();

  return (
    <>
      <IosListSection
        className="px-0"
        header={messages.Caption}
        footer={messages["The bar adds height to the image instead of covering it."]}
      >
        <li className="relative flex flex-col gap-1 px-4 py-2.5 after:absolute after:right-0 after:bottom-0 after:left-4 after:h-px after:scale-y-50 after:bg-ios-separator">
          <Text as="label" htmlFor={textId} className="text-ios-footnote text-ios-secondary-label">
            {messages["Caption Text"]}
          </Text>
          <textarea
            id={textId}
            rows={3}
            value={settings.text}
            className="w-full resize-none bg-transparent text-ios-body text-ios-label caret-ios-tint outline-none"
            onChange={function changeText(event: {
              readonly currentTarget: { readonly value: string };
            }) {
              onChange({ ...settings, text: event.currentTarget.value });
            }}
          />
        </li>
        <li className={segmentRowClassName}>
          <Text as="span" className="text-ios-body text-ios-label">
            {messages.Position}
          </Text>
          <IosSegmentedControl<CaptionSettings["position"]>
            className="w-48"
            label={messages.Position}
            value={settings.position}
            options={[
              { value: "top", label: messages.Top },
              { value: "bottom", label: messages.Bottom },
            ]}
            onChange={function changePosition(position) {
              onChange({ ...settings, position });
            }}
          />
        </li>
        <ToolColorRow
          label={messages["Bar Color"]}
          value={settings.barColor}
          onChange={function changeBarColor(barColor) {
            onChange({ ...settings, barColor });
          }}
        />
        <ToolSliderRow
          label={messages.Padding}
          min={0}
          max={15}
          step={0.5}
          value={settings.padding}
          formatValue={formatPercent}
          onChange={function changePadding(padding) {
            onChange({ ...settings, padding });
          }}
        />
      </IosListSection>
      <IosListSection className="px-0" header={messages["Text Style"]}>
        <ToolSelectRow
          label={messages.Font}
          value={settings.fontId}
          options={createFontOptions(messages)}
          onChange={function changeFont(fontId) {
            onChange({ ...settings, fontId });
          }}
        />
        <IosSwitchRow
          label={messages.Bold}
          checked={settings.bold}
          onCheckedChange={function changeBold(bold) {
            onChange({ ...settings, bold });
          }}
        />
        <ToolSliderRow
          label={messages["Text Size"]}
          min={2}
          max={20}
          step={0.5}
          value={settings.size}
          formatValue={formatPercent}
          onChange={function changeSize(size) {
            onChange({ ...settings, size });
          }}
        />
        <ToolColorRow
          label={messages.Color}
          value={settings.color}
          onChange={function changeColor(color) {
            onChange({ ...settings, color });
          }}
        />
        <li className={segmentRowClassName}>
          <Text as="span" className="text-ios-body text-ios-label">
            {messages.Alignment}
          </Text>
          <IosSegmentedControl<TextAlignment>
            className="w-56"
            label={messages.Alignment}
            value={settings.align}
            options={[
              { value: "left", label: messages.Left },
              { value: "center", label: messages.Center },
              { value: "right", label: messages.Right },
            ]}
            onChange={function changeAlignment(align) {
              onChange({ ...settings, align });
            }}
          />
        </li>
      </IosListSection>
    </>
  );
}
