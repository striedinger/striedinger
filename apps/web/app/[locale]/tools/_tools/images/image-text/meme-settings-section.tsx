"use client";
import type * as React from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ImageTextMessageKey } from "./image-text-messages";
import type { MemeSettings } from "./image-text-state";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolColorRow } from "../../../../../../components/tools/tool-color-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { formatPercent } from "../editing-kit/format-values";
import { createFontOptions } from "../editing-kit/text-font-options";

interface MemeSettingsSectionProps {
  readonly messages: ToolMessages<ImageTextMessageKey>;
  readonly onChange: (settings: MemeSettings) => void;
  readonly settings: MemeSettings;
}

export function MemeSettingsSection({
  messages,
  onChange,
  settings,
}: MemeSettingsSectionProps): React.JSX.Element {
  return (
    <>
      <IosListSection className="px-0" header={messages.Text}>
        <ToolTextInputRow
          label={messages["Top Text"]}
          value={settings.top}
          onChange={function changeTop(top) {
            onChange({ ...settings, top });
          }}
        />
        <ToolTextInputRow
          label={messages["Bottom Text"]}
          value={settings.bottom}
          onChange={function changeBottom(bottom) {
            onChange({ ...settings, bottom });
          }}
        />
        <IosSwitchRow
          label={messages["All Caps"]}
          checked={settings.uppercase}
          onCheckedChange={function changeUppercase(uppercase) {
            onChange({ ...settings, uppercase });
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
          label={messages["Fit Text Automatically"]}
          checked={settings.autoSize}
          onCheckedChange={function changeAutoSize(autoSize) {
            onChange({ ...settings, autoSize });
          }}
        />
        {settings.autoSize ? null : (
          <ToolSliderRow
            label={messages["Text Size"]}
            min={2}
            max={25}
            step={0.5}
            value={settings.size}
            formatValue={formatPercent}
            onChange={function changeSize(size) {
              onChange({ ...settings, size });
            }}
          />
        )}
        <ToolColorRow
          label={messages.Color}
          value={settings.color}
          onChange={function changeColor(color) {
            onChange({ ...settings, color });
          }}
        />
        <ToolColorRow
          label={messages["Outline Color"]}
          value={settings.outlineColor}
          onChange={function changeOutlineColor(outlineColor) {
            onChange({ ...settings, outlineColor });
          }}
        />
      </IosListSection>
    </>
  );
}
