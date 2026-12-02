import type { ToolPageLoaders } from "../tool-page-types";

export const imagesGeneratorsToolPages: ToolPageLoaders = {
  "image-metadata": function loadImageMetadata() {
    return import("./image-metadata/image-metadata-page");
  },
  "remove-metadata": function loadRemoveMetadata() {
    return import("./remove-metadata/remove-metadata-page");
  },
  "color-extractor": function loadColorExtractor() {
    return import("./color-extractor/color-extractor-page");
  },
  "color-blindness-simulator": function loadColorBlindnessSimulator() {
    return import("./color-blindness-simulator/color-blindness-simulator-page");
  },
  "gif-maker": function loadGifMaker() {
    return import("./gif-maker/gif-maker-page");
  },
  "gif-frames": function loadGifFrames() {
    return import("./gif-frames/gif-frames-page");
  },
  "favicon-generator": function loadFaviconGenerator() {
    return import("./favicon-generator/favicon-generator-page");
  },
  "sprite-sheet-generator": function loadSpriteSheetGenerator() {
    return import("./sprite-sheet-generator/sprite-sheet-generator-page");
  },
  "placeholder-image": function loadPlaceholderImage() {
    return import("./placeholder-image/placeholder-image-page");
  },
  "background-generator": function loadBackgroundGenerator() {
    return import("./background-generator/background-generator-page");
  },
};
