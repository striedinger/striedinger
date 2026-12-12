"use client";
import type * as React from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { InkColor, RemoveBackgroundSettings } from "./background-removal";
import type { RemoveBackgroundMessageKey } from "./remove-background-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolColorRow } from "../../../../../../components/tools/tool-color-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { formatPercent } from "../editing-kit/format-values";
import { chromaPresets } from "./background-removal";

interface BackgroundSettingsSectionProps {
  readonly isPicking: boolean;
  readonly messages: ToolMessages<RemoveBackgroundMessageKey>;
  readonly onChange: (settings: RemoveBackgroundSettings) => void;
  readonly onPickingChange: (isPicking: boolean) => void;
  readonly onTrimChange: (trim: boolean) => void;
  readonly settings: RemoveBackgroundSettings;
  readonly trim: boolean;
}

type ScreenColor = "green" | "blue" | "custom";

function getScreenColor(color: string): ScreenColor {
  if (color === chromaPresets.green) return "green";
  if (color === chromaPresets.blue) return "blue";
  return "custom";
}

export function BackgroundSettingsSection({
  isPicking,
  messages,
  onChange,
  onPickingChange,
  onTrimChange,
  settings,
  trim,
}: BackgroundSettingsSectionProps): React.JSX.Element {
  function update(patch: Partial<RemoveBackgroundSettings>) {
    onChange({ ...settings, ...patch });
  }

  const pickButton = (
    <li className="flex justify-end px-4 py-2">
      <button
        type="button"
        aria-pressed={isPicking}
        className={iosChipButtonClassName}
        onClick={function togglePicking() {
          onPickingChange(!isPicking);
        }}
      >
        {isPicking ? messages.Cancel : messages["Pick from Image"]}
      </button>
    </li>
  );

  return (
    <IosListSection
      className="px-0"
      header={messages.Settings}
      footer={isPicking ? messages["Tap the image to pick a color."] : null}
    >
      {settings.mode === "plain" ? (
        <>
          <IosSwitchRow
            label={messages["Detect Automatically"]}
            checked={settings.backgroundColor === null}
            onCheckedChange={function changeDetection(detect) {
              update({ backgroundColor: detect ? null : "#ffffff" });
            }}
          />
          {settings.backgroundColor === null ? null : (
            <>
              <ToolColorRow
                label={messages["Background Color"]}
                value={settings.backgroundColor}
                onChange={function changeColor(backgroundColor) {
                  update({ backgroundColor });
                }}
              />
              {pickButton}
            </>
          )}
        </>
      ) : null}
      {settings.mode === "color" ? (
        <>
          <ToolColorRow
            label={messages["Key Color"]}
            value={settings.backgroundColor ?? "#ffffff"}
            onChange={function changeColor(backgroundColor) {
              update({ backgroundColor });
            }}
          />
          {pickButton}
        </>
      ) : null}
      {settings.mode === "chroma" ? (
        <>
          <ToolSelectRow<ScreenColor>
            label={messages["Screen Color"]}
            value={getScreenColor(settings.chromaColor)}
            options={[
              { value: "green", label: messages.Green },
              { value: "blue", label: messages.Blue },
              { value: "custom", label: messages.Custom },
            ]}
            onChange={function changeScreen(screen) {
              if (screen === "custom") onPickingChange(true);
              else update({ chromaColor: chromaPresets[screen] });
            }}
          />
          <ToolColorRow
            label={messages["Key Color"]}
            value={settings.chromaColor}
            onChange={function changeChromaColor(chromaColor) {
              update({ chromaColor });
            }}
          />
          {pickButton}
        </>
      ) : null}
      {settings.mode === "ink" ? (
        <>
          <ToolSliderRow
            label={messages["Ink Threshold"]}
            min={20}
            max={250}
            value={settings.inkThreshold}
            onChange={function changeThreshold(inkThreshold) {
              update({ inkThreshold });
            }}
          />
          <ToolSelectRow<InkColor>
            label={messages["Ink Color"]}
            value={settings.inkColor}
            options={[
              { value: "original", label: messages["Keep Original"] },
              { value: "black", label: messages.Black },
              { value: "blue", label: messages.Blue },
            ]}
            onChange={function changeInkColor(inkColor) {
              update({ inkColor });
            }}
          />
        </>
      ) : (
        <ToolSliderRow
          label={messages.Tolerance}
          min={0}
          max={60}
          value={settings.tolerance}
          onChange={function changeTolerance(tolerance) {
            update({ tolerance });
          }}
        />
      )}
      <ToolSliderRow
        label={messages["Edge Softness"]}
        min={0}
        max={100}
        value={settings.softness}
        onChange={function changeSoftness(softness) {
          update({ softness });
        }}
      />
      {settings.mode === "chroma" ? (
        <ToolSliderRow
          label={messages["Spill Suppression"]}
          min={0}
          max={100}
          value={settings.spill}
          formatValue={formatPercent}
          onChange={function changeSpill(spill) {
            update({ spill });
          }}
        />
      ) : null}
      <IosSwitchRow
        label={messages["Trim Transparent Edges"]}
        checked={trim}
        onCheckedChange={onTrimChange}
      />
    </IosListSection>
  );
}
