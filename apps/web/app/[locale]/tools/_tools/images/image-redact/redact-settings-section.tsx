"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ImageRedactMessageKey } from "./image-redact-messages";
import type { RedactSettings, RedactStyle } from "./redact-regions";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { ToolColorRow } from "../../../../../../components/tools/tool-color-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { formatPercent } from "../editing-kit/format-values";

interface RedactSettingsSectionProps {
  readonly canApplyToAll: boolean;
  readonly footer: string | null;
  readonly messages: ToolMessages<ImageRedactMessageKey>;
  readonly onApplyToAll: () => void;
  readonly onChange: (settings: RedactSettings) => void;
  readonly settings: RedactSettings;
}

export function RedactSettingsSection({
  canApplyToAll,
  footer,
  messages,
  onApplyToAll,
  onChange,
  settings,
}: RedactSettingsSectionProps): React.JSX.Element {
  return (
    <IosListSection className="px-0" header={messages.Effect} footer={footer}>
      <li className="relative flex flex-col gap-2 px-4 py-2.5 after:absolute after:right-0 after:bottom-0 after:left-4 after:h-px after:scale-y-50 after:bg-ios-separator">
        <Text as="span" className="sr-only">
          {messages.Effect}
        </Text>
        <IosSegmentedControl<RedactStyle>
          label={messages.Effect}
          value={settings.style}
          options={[
            { value: "blur", label: messages.Blur },
            { value: "pixelate", label: messages.Pixelate },
            { value: "fill", label: messages["Solid Box"] },
          ]}
          onChange={function changeStyle(style) {
            onChange({ ...settings, style });
          }}
        />
      </li>
      {settings.style === "blur" ? (
        <ToolSliderRow
          label={messages["Blur Strength"]}
          min={5}
          max={100}
          value={settings.blurStrength}
          onChange={function changeStrength(blurStrength) {
            onChange({ ...settings, blurStrength });
          }}
        />
      ) : null}
      {settings.style === "pixelate" ? (
        <ToolSliderRow
          label={messages["Block Size"]}
          min={0.5}
          max={10}
          step={0.5}
          value={settings.blockSize}
          formatValue={formatPercent}
          onChange={function changeBlockSize(blockSize) {
            onChange({ ...settings, blockSize });
          }}
        />
      ) : null}
      {settings.style === "fill" ? (
        <ToolColorRow
          label={messages.Color}
          value={settings.fillColor}
          onChange={function changeColor(fillColor) {
            onChange({ ...settings, fillColor });
          }}
        />
      ) : null}
      {canApplyToAll ? (
        <li className="flex justify-end px-4 py-2">
          <button type="button" className={iosChipButtonClassName} onClick={onApplyToAll}>
            {messages["Apply to All Areas"]}
          </button>
        </li>
      ) : null}
    </IosListSection>
  );
}
