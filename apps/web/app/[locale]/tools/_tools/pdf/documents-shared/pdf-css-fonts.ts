export type StandardFontFamily = "helvetica" | "times" | "courier";

const cssFontFamilies: Readonly<Record<StandardFontFamily, string>> = {
  courier: '"Courier New", Courier, ui-monospace, monospace',
  helvetica: "Helvetica, Arial, system-ui, sans-serif",
  times: '"Times New Roman", Times, ui-serif, serif',
};

export function getCssFontFamily(family: StandardFontFamily) {
  return cssFontFamilies[family];
}
