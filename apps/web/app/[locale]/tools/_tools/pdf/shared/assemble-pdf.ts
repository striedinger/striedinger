import type { PDFDocument, PDFPage } from "pdf-lib";

/** One page of an assembled PDF: a source page, optionally turned, or a blank page. */
export type AssemblyPage =
  | {
      kind: "pdf";
      /** The key of the page's source in the `sources` map. */
      documentId: string;
      /** 1-based. */
      pageNumber: number;
      /** Clockwise degrees added to the page's own rotation, a multiple of 90. */
      rotation?: number;
    }
  | { kind: "blank"; height: number; width: number };

export interface AssemblePdfOptions {
  /** Copies title, author, subject, keywords, and creator from this source. */
  metadataFrom?: string | undefined;
}

/**
 * Builds a new PDF from pages of decrypted source PDFs, keeping each page's content, fonts,
 * and annotations. Only the pages used are copied, so content of left-out pages never
 * reaches the new file. Each source is parsed once however many of its pages are used.
 */
export async function assemblePdf(
  sources: ReadonlyMap<string, Uint8Array>,
  pages: readonly AssemblyPage[],
  options: AssemblePdfOptions = {},
): Promise<Uint8Array> {
  const { PDFDocument, degrees } = await import("pdf-lib");
  const output = await PDFDocument.create({ updateMetadata: false });
  const loaded = new Map<string, PDFDocument>();

  async function loadSource(documentId: string) {
    const known = loaded.get(documentId);
    if (known) return known;
    const bytes = sources.get(documentId);
    if (!bytes) throw new Error(`Unknown PDF source ${documentId}.`);
    const document = await PDFDocument.load(bytes, {
      throwOnInvalidObject: false,
      updateMetadata: false,
    });
    loaded.set(documentId, document);
    return document;
  }

  const requestedIndexes = new Map<string, number[]>();
  for (const page of pages) {
    if (page.kind !== "pdf") continue;
    const indexes = requestedIndexes.get(page.documentId) ?? [];
    indexes.push(page.pageNumber - 1);
    requestedIndexes.set(page.documentId, indexes);
  }

  const copiedPages = new Map<string, PDFPage[]>();
  for (const [documentId, indexes] of requestedIndexes) {
    // oxlint-disable-next-line no-await-in-loop -- Sources load one at a time to bound memory.
    const source = await loadSource(documentId);
    // oxlint-disable-next-line no-await-in-loop -- Each source's pages are copied in one batch.
    copiedPages.set(documentId, await output.copyPages(source, indexes));
  }

  for (const page of pages) {
    if (page.kind === "blank") {
      output.addPage([page.width, page.height]);
      continue;
    }
    const copied = copiedPages.get(page.documentId)?.shift();
    if (!copied) continue;
    if (page.rotation !== undefined && page.rotation !== 0) {
      const rotation = (((copied.getRotation().angle + page.rotation) % 360) + 360) % 360;
      copied.setRotation(degrees(rotation));
    }
    output.addPage(copied);
  }

  if (options.metadataFrom !== undefined) {
    const metadataSource = await loadSource(options.metadataFrom);
    copyMetadata(metadataSource, output);
  }
  return output.save();
}

function copyMetadata(source: PDFDocument, output: PDFDocument) {
  if (source.context.trailerInfo.Info === undefined) return;
  try {
    const title = source.getTitle();
    const author = source.getAuthor();
    const subject = source.getSubject();
    const keywords = source.getKeywords();
    const creator = source.getCreator();
    if (title) output.setTitle(title);
    if (author) output.setAuthor(author);
    if (subject) output.setSubject(subject);
    if (keywords) output.setKeywords([keywords]);
    if (creator) output.setCreator(creator);
  } catch {}
}

/** Wraps saved PDF bytes as a file to download. */
export function createPdfBlob(bytes: Uint8Array) {
  return new Blob([bytes as Uint8Array<ArrayBuffer>], { type: "application/pdf" });
}
