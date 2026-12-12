"use client";
import type * as React from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { AudioSpectrogramMessageKey } from "./audio-spectrogram-messages";
import type { Colormap } from "./colormaps";
import type { SpectrogramSettings } from "./spectrogram-settings";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { colormaps } from "./colormaps";
import { windowSizes } from "./spectrogram-settings";

interface SpectrogramSettingsSectionProps {
  readonly messages: ToolMessages<AudioSpectrogramMessageKey>;
  readonly onChange: (settings: SpectrogramSettings) => void;
  readonly settings: SpectrogramSettings;
}

const colormapLabelKeys = {
  grayscale: "Grayscale",
  inferno: "Inferno",
  magma: "Magma",
  ocean: "Ocean",
  viridis: "Viridis",
} as const satisfies Record<Colormap, AudioSpectrogramMessageKey>;

function formatDecibels(value: number) {
  return `${value} dB`;
}

export function SpectrogramSettingsSection({
  messages,
  onChange,
  settings,
}: SpectrogramSettingsSectionProps): React.JSX.Element {
  return (
    <IosListSection
      className="px-0"
      header={messages.Display}
      footer={
        messages["Larger windows separate close frequencies; smaller ones follow fast changes."]
      }
    >
      <ToolSelectRow
        label={messages["Window Size"]}
        value={String(settings.windowSize)}
        options={windowSizes.map(function createOption(size) {
          return { label: String(size), value: String(size) };
        })}
        onChange={function changeWindow(value) {
          onChange({ ...settings, windowSize: Number(value) });
        }}
      />
      <ToolSelectRow
        label={messages["Frequency Scale"]}
        value={settings.scale}
        options={[
          { label: messages.Linear, value: "linear" },
          { label: messages.Logarithmic, value: "logarithmic" },
        ]}
        onChange={function changeScale(scale) {
          onChange({ ...settings, scale });
        }}
      />
      <ToolSelectRow
        label={messages.Colors}
        value={settings.colormap}
        options={colormaps.map(function createOption(colormap) {
          return { label: messages[colormapLabelKeys[colormap]], value: colormap };
        })}
        onChange={function changeColormap(colormap) {
          onChange({ ...settings, colormap });
        }}
      />
      <ToolSliderRow
        label={messages.Floor}
        min={-140}
        max={-30}
        step={5}
        value={settings.minimumDecibels}
        formatValue={formatDecibels}
        onChange={function changeFloor(minimumDecibels) {
          onChange({ ...settings, minimumDecibels });
        }}
      />
      <IosSwitchRow
        label={messages["Pitch Tracking"]}
        checked={settings.showPitch}
        onCheckedChange={function changePitch(showPitch) {
          onChange({ ...settings, showPitch });
        }}
      />
      <ToolNumberRow
        label={messages["Reference Pitch (A4)"]}
        min={400}
        max={480}
        step={0.5}
        unit="Hz"
        value={settings.referencePitch}
        onChange={function changeReference(referencePitch) {
          if (Number.isFinite(referencePitch)) {
            onChange({ ...settings, referencePitch: Math.min(480, Math.max(400, referencePitch)) });
          }
        }}
      />
    </IosListSection>
  );
}
