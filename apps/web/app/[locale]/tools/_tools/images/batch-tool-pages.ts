import type { ToolPageLoaders } from "../tool-page-types";

export const imagesBatchToolPages: ToolPageLoaders = {
  "image-resize": function loadImageResize() {
    return import("./image-resize/image-resize-page");
  },
  "image-transform": function loadImageTransform() {
    return import("./image-transform/image-transform-page");
  },
  "image-split": function loadImageSplit() {
    return import("./image-split/image-split-page");
  },
  "image-combine": function loadImageCombine() {
    return import("./image-combine/image-combine-page");
  },
  "contact-sheet": function loadContactSheet() {
    return import("./contact-sheet/contact-sheet-page");
  },
  "image-compare": function loadImageCompare() {
    return import("./image-compare/image-compare-page");
  },
  "image-viewer": function loadImageViewer() {
    return import("./image-viewer/image-viewer-page");
  },
  "image-to-ascii": function loadImageToAscii() {
    return import("./image-to-ascii/image-to-ascii-page");
  },
  "screenshot-studio": function loadScreenshotStudio() {
    return import("./screenshot-studio/screenshot-studio-page");
  },
};
