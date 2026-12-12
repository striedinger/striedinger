/* oxlint-disable no-await-in-loop */

import { openPdfDocument } from "./open-pdf-document";

const maximumCharacters = 16_000;

export async function extractPdfText(file: File, password: string, signal: AbortSignal) {
  const loadingTask = await openPdfDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    password: password || undefined,
  });
  try {
    const document = await loadingTask.promise;
    let text = "";
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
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
      .replaceAll(/[ \t]+/g, " ")
      .replaceAll(/\n{3,}/g, "\n\n")
      .trim()
      .slice(0, maximumCharacters);
  } finally {
    await loadingTask.destroy();
  }
}
