import type { PDFDocumentProxy } from "pdfjs-dist";

type PageReference = Parameters<PDFDocumentProxy["getPageIndex"]>[0];

export async function findDestinationPageIndex(document: PDFDocumentProxy, destination: unknown) {
  const resolved: unknown =
    typeof destination === "string" ? await document.getDestination(destination) : destination;
  if (!Array.isArray(resolved)) return undefined;
  const target: unknown = resolved[0];
  if (typeof target === "number") return target;
  if (typeof target === "object" && target !== null) {
    return document.getPageIndex(target as PageReference);
  }
  return undefined;
}
