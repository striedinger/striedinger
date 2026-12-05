import type { CodeThemeId, BackgroundPresetId } from "./code-themes";
import type { CodeLanguage } from "./highlight-code";
import type { BackgroundMode } from "./render-code-image";

export interface CodeImageSettings {
  backgroundMode: BackgroundMode;
  backgroundPreset: BackgroundPresetId;
  fixedWidth: number;
  fontSize: number;
  isFixedWidth: boolean;
  language: CodeLanguage | "auto";
  lineNumbers: boolean;
  padding: number;
  showsWindowControls: boolean;
  solidColor: string;
  themeId: CodeThemeId;
  title: string;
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
