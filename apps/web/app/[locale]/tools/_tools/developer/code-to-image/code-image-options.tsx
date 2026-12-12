"use client";
import type * as React from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { CodeImageSettings } from "./code-image-settings";
import type { BackgroundPresetId, CodeThemeId } from "./code-themes";
import type { CodeToImageMessageKey } from "./code-to-image-messages";
import type { CodeLanguage } from "./highlight-code";
import type { BackgroundMode } from "./render-code-image";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolColorRow } from "../../../../../../components/tools/tool-color-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { maximumImageWidth, minimumImageWidth } from "./code-image-settings";
import { backgroundPresetIds, codeThemeIds } from "./code-themes";
import { codeLanguageIds, codeLanguages } from "./highlight-code";

interface CodeImageOptionsProps {
  readonly detectedLanguage: CodeLanguage | "";
  readonly messages: ToolMessages<CodeToImageMessageKey>;
  readonly onChange: (change: Partial<CodeImageSettings>) => void;
  readonly settings: CodeImageSettings;
}

const themeLabelKeys: Readonly<Record<CodeThemeId, CodeToImageMessageKey>> = {
  daylight: "Daylight",
  paper: "Paper",
  midnight: "Midnight",
  ocean: "Ocean",
  ember: "Ember",
  forest: "Forest",
};

const presetLabelKeys: Readonly<Record<BackgroundPresetId, CodeToImageMessageKey>> = {
  sunset: "Sunset",
  ocean: "Ocean",
  grape: "Grape",
  mint: "Mint",
  peach: "Peach",
  slate: "Slate",
};

function formatPixels(value: number) {
  return `${value} px`;
}

export function CodeImageOptions({
  detectedLanguage,
  messages,
  onChange,
  settings,
}: CodeImageOptionsProps): React.JSX.Element {
  const autoLabel = detectedLanguage
    ? formatMessage(messages["Auto-detect ({language})"], {
        language: codeLanguages[detectedLanguage],
      })
    : messages["Auto-detect"];
  const backgroundLabels: Readonly<Record<BackgroundMode, string>> = {
    gradient: messages.Gradient,
    solid: messages["Solid color"],
    transparent: messages.Transparent,
  };

  return (
    <>
      <IosListSection className="px-0" header={messages.Style}>
        <ToolSelectRow<CodeLanguage | "auto">
          label={messages.Language}
          value={settings.language}
          options={[
            { value: "auto", label: autoLabel },
            ...codeLanguageIds.map(function toOption(id) {
              return { value: id, label: codeLanguages[id] };
            }),
          ]}
          onChange={function updateLanguage(language) {
            onChange({ language });
          }}
        />
        <ToolSelectRow
          label={messages.Theme}
          value={settings.themeId}
          options={codeThemeIds.map(function toOption(id) {
            return { value: id, label: messages[themeLabelKeys[id]] };
          })}
          onChange={function updateTheme(themeId) {
            onChange({ themeId });
          }}
        />
        <ToolSliderRow
          label={messages["Font size"]}
          min={10}
          max={28}
          value={settings.fontSize}
          formatValue={formatPixels}
          onChange={function updateFontSize(fontSize) {
            onChange({ fontSize });
          }}
        />
        <IosSwitchRow
          label={messages["Line numbers"]}
          checked={settings.lineNumbers}
          onCheckedChange={function updateLineNumbers(lineNumbers) {
            onChange({ lineNumbers });
          }}
        />
        <IosSwitchRow
          label={messages["Window controls"]}
          checked={settings.showsWindowControls}
          onCheckedChange={function updateWindowControls(showsWindowControls) {
            onChange({ showsWindowControls });
          }}
        />
        <ToolTextInputRow
          label={messages.Title}
          value={settings.title}
          placeholder={messages.Optional}
          onChange={function updateTitle(title) {
            onChange({ title: title.slice(0, 120) });
          }}
        />
      </IosListSection>
      <IosListSection className="px-0" header={messages.Layout}>
        <ToolSliderRow
          label={messages.Padding}
          min={0}
          max={128}
          step={8}
          value={settings.padding}
          formatValue={formatPixels}
          onChange={function updatePadding(padding) {
            onChange({ padding });
          }}
        />
        <IosSwitchRow
          label={messages["Fixed width"]}
          checked={settings.isFixedWidth}
          onCheckedChange={function updateIsFixedWidth(isFixedWidth) {
            onChange({ isFixedWidth });
          }}
        />
        {settings.isFixedWidth ? (
          <ToolNumberRow
            label={messages.Width}
            min={minimumImageWidth}
            max={maximumImageWidth}
            step={10}
            unit="px"
            value={settings.fixedWidth}
            onChange={function updateFixedWidth(fixedWidth) {
              onChange({ fixedWidth });
            }}
          />
        ) : null}
        <ToolSelectRow
          label={messages.Background}
          value={settings.backgroundMode}
          options={(["gradient", "solid", "transparent"] as const).map(function toOption(mode) {
            return { value: mode, label: backgroundLabels[mode] };
          })}
          onChange={function updateBackgroundMode(backgroundMode) {
            onChange({ backgroundMode });
          }}
        />
        {settings.backgroundMode === "gradient" ? (
          <ToolSelectRow
            label={messages.Colors}
            value={settings.backgroundPreset}
            options={backgroundPresetIds.map(function toOption(id) {
              return { value: id, label: messages[presetLabelKeys[id]] };
            })}
            onChange={function updatePreset(backgroundPreset) {
              onChange({ backgroundPreset });
            }}
          />
        ) : null}
        {settings.backgroundMode === "solid" ? (
          <ToolColorRow
            label={messages.Color}
            value={settings.solidColor}
            onChange={function updateSolidColor(solidColor) {
              onChange({ solidColor });
            }}
          />
        ) : null}
      </IosListSection>
    </>
  );
}
