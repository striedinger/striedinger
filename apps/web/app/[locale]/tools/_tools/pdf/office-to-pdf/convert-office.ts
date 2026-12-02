import { createPrintDocument, sanitizeHtml } from "../documents-shared/print-html";

export interface OfficeConversion {
  /** The sanitized print-ready document. */
  html: string;
  kind: "docx" | "pptx";
  /** Slides in a presentation, or paragraphs mammoth could not map. */
  count: number;
}

interface DocxPageOptions {
  language: string;
  margin: string;
  size: string;
  title: string;
}

const docxStylesheet = `
body { font-family: Calibri, Carlito, "Segoe UI", "Helvetica Neue", Arial, "Noto Sans", sans-serif; }
p { margin: 0 0 0.6em; }
li > p { margin: 0; }
`;

/** Converts a Word document to sanitized HTML with mammoth, which keeps headings, lists, tables, and images. */
export async function convertDocx(file: File, options: DocxPageOptions): Promise<OfficeConversion> {
  const mammoth = await import("mammoth");
  const result = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() });
  const warnings = result.messages.filter(function isWarning(message) {
    return message.type === "warning";
  }).length;
  return {
    count: warnings,
    html: createPrintDocument(sanitizeHtml(result.value), { ...options, extraCss: docxStylesheet }),
    kind: "docx",
  };
}

const maximumUnzippedBytes = 300 * 1024 * 1024;

/** Unzips a PowerPoint file, reads its slides, and lays each out on a page the slide's size. */
export async function convertPptx(
  file: File,
  options: { language: string; title: string },
): Promise<OfficeConversion> {
  const [{ unzipSync }, { parsePptx }, { renderPptxHtml }] = await Promise.all([
    import("fflate"),
    import("./parse-pptx"),
    import("./render-pptx-html"),
  ]);
  let total = 0;
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter(entry) {
      const wanted =
        /^ppt\/(?:presentation\.xml|_rels\/|slides\/|slideLayouts\/|slideMasters\/|theme\/|media\/)/.test(
          entry.name,
        );
      if (!wanted) return false;
      total += entry.originalSize;
      if (total > maximumUnzippedBytes) throw new RangeError("The presentation is too large.");
      return true;
    },
  });
  const presentation = parsePptx(files);
  const { body, css } = renderPptxHtml(presentation);
  return {
    count: presentation.slides.length,
    html: createPrintDocument(sanitizeHtml(body), {
      extraCss: css,
      language: options.language,
      margin: "0",
      size: `${presentation.width}pt ${presentation.height}pt`,
      title: options.title,
    }),
    kind: "pptx",
  };
}
