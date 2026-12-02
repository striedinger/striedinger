import type { ToolPageLoaders } from "../tool-page-types";

export const pdfDocumentsToolPages: ToolPageLoaders = {
  "create-pdf": function loadCreatePdf() {
    return import("./create-pdf/create-pdf-page");
  },
  "office-to-pdf": function loadOfficeToPdf() {
    return import("./office-to-pdf/office-to-pdf-page");
  },
  "pdf-compare": function loadPdfCompare() {
    return import("./pdf-compare/pdf-compare-page");
  },
  "pdf-editor": function loadPdfEditor() {
    return import("./pdf-editor/pdf-editor-page");
  },
  "pdf-flatten": function loadPdfFlatten() {
    return import("./pdf-flatten/pdf-flatten-page");
  },
  "pdf-imposition": function loadPdfImposition() {
    return import("./pdf-imposition/pdf-imposition-page");
  },
  "pdf-page-size": function loadPdfPageSize() {
    return import("./pdf-page-size/pdf-page-size-page");
  },
  "pdf-protect": function loadPdfProtect() {
    return import("./pdf-protect/pdf-protect-page");
  },
  "pdf-redact": function loadPdfRedact() {
    return import("./pdf-redact/pdf-redact-page");
  },
  "pdf-stamp": function loadPdfStamp() {
    return import("./pdf-stamp/pdf-stamp-page");
  },
};
