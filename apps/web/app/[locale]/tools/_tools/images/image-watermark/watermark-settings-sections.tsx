"use client";

import { Text } from "@workspace/ui/components/text";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ImageWatermarkMessageKey } from "./image-watermark-messages";
import type { WatermarkLayout, WatermarkSettings } from "./watermark-layout";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolColorRow } from "../../../../../../components/tools/tool-color-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { formatDegrees, formatPercent } from "../editing-kit/format-values";
import { createFontOptions } from "../editing-kit/text-font-options";
import { AnchorGridPicker } from "./anchor-grid-picker";

interface WatermarkSettingsSectionsProps {
  messages: ToolMessages<ImageWatermarkMessageKey>;
  onChange: (settings: WatermarkSettings) => void;
  settings: WatermarkSettings;
}

/** The watermark's text and style, and where it goes: one position or tiled across. */
export function WatermarkSettingsSections({
  messages,
  onChange,
  settings,
}: WatermarkSettingsSectionsProps) {
  function update(patch: Partial<WatermarkSettings>) {
    onChange({ ...settings, ...patch });
  }

  return (
    <>
      <IosListSection
        className="px-0"
        header={messages.Watermark}
        footer={messages["Sizes are relative to each image's width."]}
      >
        <ToolTextInputRow
          label={messages.Text}
          value={settings.text}
          placeholder={messages["© Your Name"]}
          onChange={function changeText(text) {
            update({ text });
          }}
        />
        <ToolSelectRow
          label={messages.Font}
          value={settings.fontId}
          options={createFontOptions(messages)}
          onChange={function changeFont(fontId) {
            update({ fontId });
          }}
        />
        <IosSwitchRow
          label={messages.Bold}
          checked={settings.bold}
          onCheckedChange={function changeBold(bold) {
            update({ bold });
          }}
        />
        <ToolSliderRow
          label={messages["Text Size"]}
          min={1}
          max={30}
          step={0.5}
          value={settings.size}
          formatValue={formatPercent}
          onChange={function changeSize(size) {
            update({ size });
          }}
        />
        <ToolColorRow
          label={messages.Color}
          value={settings.color}
          onChange={function changeColor(color) {
            update({ color });
          }}
        />
        <ToolSliderRow
          label={messages.Opacity}
          min={5}
          max={100}
          value={settings.opacity}
          formatValue={formatPercent}
          onChange={function changeOpacity(opacity) {
            update({ opacity });
          }}
        />
        <ToolSliderRow
          label={messages.Rotation}
          min={-90}
          max={90}
          value={settings.rotation}
          formatValue={formatDegrees}
          onChange={function changeRotation(rotation) {
            update({ rotation });
          }}
        />
        <IosSwitchRow
          label={messages.Shadow}
          checked={settings.shadow}
          onCheckedChange={function changeShadow(shadow) {
            update({ shadow });
          }}
        />
      </IosListSection>
      <IosListSection className="px-0" header={messages.Placement}>
        <li className="relative px-4 py-2.5 after:absolute after:right-0 after:bottom-0 after:left-4 after:h-px after:scale-y-50 after:bg-ios-separator">
          <IosSegmentedControl<WatermarkLayout>
            label={messages.Placement}
            value={settings.layout}
            options={[
              { value: "single", label: messages.Single },
              { value: "tiled", label: messages.Tiled },
            ]}
            onChange={function changeLayout(layout) {
              update({
                layout,
                rotation: layout === "tiled" && settings.rotation === 0 ? -30 : settings.rotation,
              });
            }}
          />
        </li>
        {settings.layout === "single" ? (
          <>
            <li className="relative flex items-center justify-between gap-4 px-4 py-3 after:absolute after:right-0 after:bottom-0 after:left-4 after:h-px after:scale-y-50 after:bg-ios-separator">
              <Text as="span" className="text-ios-body text-ios-label">
                {messages.Position}
              </Text>
              <AnchorGridPicker
                label={messages.Position}
                value={settings.anchor}
                labels={{
                  "top-left": messages["Top Left"],
                  top: messages["Top Center"],
                  "top-right": messages["Top Right"],
                  left: messages["Middle Left"],
                  center: messages.Center,
                  right: messages["Middle Right"],
                  "bottom-left": messages["Bottom Left"],
                  bottom: messages["Bottom Center"],
                  "bottom-right": messages["Bottom Right"],
                }}
                onChange={function changeAnchor(anchor) {
                  update({ anchor });
                }}
              />
            </li>
            <ToolSliderRow
              label={messages.Margin}
              min={0}
              max={20}
              step={0.5}
              value={settings.margin}
              formatValue={formatPercent}
              onChange={function changeMargin(margin) {
                update({ margin });
              }}
            />
          </>
        ) : (
          <ToolSliderRow
            label={messages.Spacing}
            min={0}
            max={50}
            step={0.5}
            value={settings.spacing}
            formatValue={formatPercent}
            onChange={function changeSpacing(spacing) {
              update({ spacing });
            }}
          />
        )}
      </IosListSection>
    </>
  );
}
