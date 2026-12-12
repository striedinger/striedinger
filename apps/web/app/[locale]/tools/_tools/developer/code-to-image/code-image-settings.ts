import type { CodeThemeId, BackgroundPresetId } from "./code-themes";
import type { CodeLanguage } from "./highlight-code";
import type { BackgroundMode } from "./render-code-image";

export interface CodeImageSettings {
  readonly backgroundMode: BackgroundMode;
  readonly backgroundPreset: BackgroundPresetId;
  readonly fixedWidth: number;
  readonly fontSize: number;
  readonly isFixedWidth: boolean;
  readonly language: CodeLanguage | "auto";
  readonly lineNumbers: boolean;
  readonly padding: number;
  readonly showsWindowControls: boolean;
  readonly solidColor: string;
  readonly themeId: CodeThemeId;
  readonly title: string;
}

export const defaultCodeImageSettings: CodeImageSettings = {
  backgroundMode: "gradient",
  backgroundPreset: "grape",
  fixedWidth: 800,
  fontSize: 15,
  isFixedWidth: false,
  language: "auto",
  lineNumbers: true,
  padding: 56,
  showsWindowControls: true,
  solidColor: "#1c1c1e",
  themeId: "midnight",
  title: "",
};

export const minimumImageWidth = 320;
export const maximumImageWidth = 2_400;
