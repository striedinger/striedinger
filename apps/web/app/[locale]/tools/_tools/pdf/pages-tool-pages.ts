import type { ToolPageLoaders } from "../tool-page-types";

export const pdfPagesToolPages: ToolPageLoaders = {
  "images-to-pdf": function loadImagesToPdf() {
    return import("./images-to-pdf/images-to-pdf-page");
  },
  "pdf-inspector": function loadPdfInspector() {
    return import("./pdf-inspector/pdf-inspector-page");
  },
  "pdf-organize": function loadPdfOrganize() {
    return import("./pdf-organize/pdf-organize-page");
  },
  "pdf-merge": function loadPdfMerge() {
    return import("./pdf-merge/pdf-merge-page");
  },
  "pdf-split": function loadPdfSplit() {
    return import("./pdf-split/pdf-split-page");
  },
  "pdf-to-text": function loadPdfToText() {
    return import("./pdf-to-text/pdf-to-text-page");
  },
  "pdf-metadata": function loadPdfMetadata() {
    return import("./pdf-metadata/pdf-metadata-page");
  },
  "pdf-to-images": function loadPdfToImages() {
    return import("./pdf-to-images/pdf-to-images-page");
  },
  "pdf-viewer": function loadPdfViewer() {
    return import("./pdf-viewer/pdf-viewer-page");
  },
  "pdf-images": function loadPdfImages() {
    return import("./pdf-images/pdf-images-page");
  },
};
