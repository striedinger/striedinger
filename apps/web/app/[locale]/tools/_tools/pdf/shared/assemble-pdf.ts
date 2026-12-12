import type { PDFDocument, PDFPage } from "pdf-lib";

import { localBytes } from "../../../../../../lib/array-buffers";
import { processBatch } from "../../../../../../lib/batch";
import { hasText } from "../../../../../../lib/values";

export type AssemblyPage =
  | {
      readonly kind: "pdf";
      readonly documentId: string;
      readonly pageNumber: number;
      readonly rotation?: number;
    }
  | { readonly kind: "blank"; readonly height: number; readonly width: number };

export interface AssemblePdfOptions {
  readonly metadataFrom?: string | undefined;
}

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
  for await (const [documentId, indexes] of processBatch(requestedIndexes)) {
    const source = await loadSource(documentId);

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

function copyMetadata<SourceType extends PDFDocument, OutputType extends PDFDocument>(
  source: Readonly<SourceType>,
  output: Readonly<OutputType>,
) {
  if (source.context.trailerInfo.Info === undefined) return;
  try {
    const title = source.getTitle();
    const author = source.getAuthor();
    const subject = source.getSubject();
    const keywords = source.getKeywords();
    const creator = source.getCreator();
    if (hasText(title)) output.setTitle(title);
    if (hasText(author)) output.setAuthor(author);
    if (hasText(subject)) output.setSubject(subject);
    if (hasText(keywords)) output.setKeywords([keywords]);
    if (hasText(creator)) output.setCreator(creator);
  } catch {}
}

export function createPdfBlob(bytes: Readonly<Uint8Array>) {
  return new Blob([localBytes(bytes)], { type: "application/pdf" });
}
