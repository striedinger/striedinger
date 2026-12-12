import { processBatch, range } from "../../../lib/batch";
import { openPdfDocument } from "./open-pdf-document";

const maximumCharacters = 16_000;

export async function extractPdfText(file: File, password: string, signal: Readonly<AbortSignal>) {
  const loadingTask = await openPdfDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    password: password || undefined,
  });
  try {
    const document = await loadingTask.promise;
    let text = "";
    for await (const pageNumber of processBatch(range(1, document.numPages + 1))) {
      signal.throwIfAborted();
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      for (const item of content.items) {
        if ("str" in item) text += item.str + (item.hasEOL ? "\n" : " ");
      }
      text += "\n";
      page.cleanup();
      if (text.length >= maximumCharacters) break;
    }
    return text
      .replaceAll(/[ \t]+/gu, " ")
      .replaceAll(/\n{3,}/gu, "\n\n")
      .trim()
      .slice(0, maximumCharacters);
  } finally {
    await loadingTask.destroy();
  }
}
