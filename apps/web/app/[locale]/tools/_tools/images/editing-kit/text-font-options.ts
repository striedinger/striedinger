import { textFontIds, type TextFontId } from "./text-layers";

export const textFontMessageKeys = ["System", "Rounded", "Monospace"] as const;

type TextFontMessageKey = (typeof textFontMessageKeys)[number];

const brandedFontNames: Readonly<Partial<Record<TextFontId, string>>> = {
  impact: "Impact",
  helvetica: "Helvetica",
  georgia: "Georgia",
  times: "Times New Roman",
  courier: "Courier",
  trebuchet: "Trebuchet",
  verdana: "Verdana",
};

const genericFontKeys: Readonly<Partial<Record<TextFontId, TextFontMessageKey>>> = {
  system: "System",
  rounded: "Rounded",
  monospace: "Monospace",
};

/** Picker options for the font families, with generic families translated. */
export function createFontOptions(messages: Readonly<Record<TextFontMessageKey, string>>) {
  return textFontIds.map(function createFontOption(value) {
    const genericKey = genericFontKeys[value];
    return {
      value,
      label: genericKey ? messages[genericKey] : (brandedFontNames[value] ?? value),
    };
  });
}
