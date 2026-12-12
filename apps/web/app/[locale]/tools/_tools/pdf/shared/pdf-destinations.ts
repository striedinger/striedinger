import type { PDFDocumentProxy } from "pdfjs-dist";

export async function findDestinationPageIndex<DocumentType extends PDFDocumentProxy>(
  document: Readonly<DocumentType>,
  destination: unknown,
): Promise<number | undefined> {
  const resolved: unknown =
    typeof destination === "string" ? await document.getDestination(destination) : destination;
  if (!Array.isArray(resolved)) return undefined;
  const target: unknown = resolved[0];
  if (typeof target === "number") return target;
  if (
    typeof target === "object" &&
    target !== null &&
    "gen" in target &&
    typeof target.gen === "number" &&
    "num" in target &&
    typeof target.num === "number"
  ) {
    return document.getPageIndex({ num: target.num, gen: target.gen });
  }
  return undefined;
}
