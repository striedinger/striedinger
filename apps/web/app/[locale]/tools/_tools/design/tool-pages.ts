import type { ToolPageLoaders } from "../tool-page-types";

export const designToolPages: ToolPageLoaders = {
  "contrast-checker": function loadContrastChecker() {
    return import("./contrast-checker/contrast-checker-page");
  },
  "color-tools": function loadColorTools() {
    return import("./color-tools/color-tools-page");
  },
  "gradient-generator": function loadGradientGenerator() {
    return import("./gradient-generator/gradient-generator-page");
  },
  "palette-generator": function loadPaletteGenerator() {
    return import("./palette-generator/palette-generator-page");
  },
  "shadow-generator": function loadShadowGenerator() {
    return import("./shadow-generator/shadow-generator-page");
  },
  "border-radius": function loadBorderRadius() {
    return import("./border-radius/border-radius-page");
  },
  "type-scale": function loadTypeScale() {
    return import("./type-scale/type-scale-page");
  },
  "font-pairing": function loadFontPairing() {
    return import("./font-pairing/font-pairing-page");
  },
  "font-inspector": function loadFontInspector() {
    return import("./font-inspector/font-inspector-page");
  },
  "css-units": function loadCssUnits() {
    return import("./css-units/css-units-page");
  },
  "clamp-generator": function loadClampGenerator() {
    return import("./clamp-generator/clamp-generator-page");
  },
  "css-style-generator": function loadCssStyleGenerator() {
    return import("./css-style-generator/css-style-generator-page");
  },
  "aspect-ratio": function loadAspectRatio() {
    return import("./aspect-ratio/aspect-ratio-page");
  },
  "dpi-calculator": function loadDpiCalculator() {
    return import("./dpi-calculator/dpi-calculator-page");
  },
};
