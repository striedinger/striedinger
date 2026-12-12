import { createPrintDocument, sanitizeHtml } from "../documents-shared/print-html";

export interface OfficeConversion {
  readonly html: string;
  readonly kind: "docx" | "pptx";
  readonly count: number;
}

interface DocxPageOptions {
  readonly language: string;
  readonly margin: string;
  readonly size: string;
  readonly title: string;
}

const docxStylesheet = `
body { font-family: Calibri, Carlito, "Segoe UI", "Helvetica Neue", Arial, "Noto Sans", sans-serif; }
p { margin: 0 0 0.6em; }
li > p { margin: 0; }
`;

export async function convertDocx(file: File, options: DocxPageOptions): Promise<OfficeConversion> {
  const mammoth = await import("mammoth");
  const result = await mammoth.convertToHtml({ arrayBuffer: await file.arrayBuffer() });
  const warnings = result.messages.filter(function isWarning(message: { readonly type: string }) {
    return message.type === "warning";
  }).length;
  return {
    count: warnings,
    html: createPrintDocument(sanitizeHtml(result.value), { ...options, extraCss: docxStylesheet }),
    kind: "docx",
  };
}

const maximumUnzippedBytes = 300 * 1024 * 1024;

export async function convertPptx(
  file: File,
  options: { readonly language: string; readonly title: string },
): Promise<OfficeConversion> {
  const [{ unzipSync }, { parsePptx }, { renderPptxHtml }] = await Promise.all([
    import("fflate"),
    import("./parse-pptx"),
    import("./render-pptx-html"),
  ]);
  let total = 0;
  const files = unzipSync(new Uint8Array(await file.arrayBuffer()), {
    filter(entry: { readonly originalSize: number; readonly name: string }) {
      const wanted =
        /^ppt\/(?:presentation\.xml|_rels\/|slides\/|slideLayouts\/|slideMasters\/|theme\/|media\/)/u.test(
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
