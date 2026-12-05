import type { ToolPageLoaders } from "../tool-page-types";

export const imagesEditingToolPages: ToolPageLoaders = {
  "photo-editor": function loadPhotoEditor() {
    return import("./photo-editor/photo-editor-page");
  },
  "image-effects": function loadImageEffects() {
    return import("./image-effects/image-effects-page");
  },
  "image-redact": function loadImageRedact() {
    return import("./image-redact/image-redact-page");
  },
  "image-text": function loadImageText() {
    return import("./image-text/image-text-page");
  },
  "image-border": function loadImageBorder() {
    return import("./image-border/image-border-page");
  },
  "remove-background": function loadRemoveBackground() {
    return import("./remove-background/remove-background-page");
  },
  "image-watermark": function loadImageWatermark() {
    return import("./image-watermark/image-watermark-page");
  },
};
