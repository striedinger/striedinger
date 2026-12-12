import type { PDFContext, PDFObject } from "pdf-lib";

import type { PageWeight } from "./split-plan";

import { type ReadonlyValue, hasText } from "../../../../../../lib/values";

const maximumDepth = 8;

export async function measurePageWeights(bytes: Readonly<Uint8Array>): Promise<PageWeight[]> {
  const { PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream, PDFRef, PDFStream } =
    await import("pdf-lib");
  const document = await PDFDocument.load(bytes, {
    throwOnInvalidObject: false,
    updateMetadata: false,
  });
  const { context } = document;

  function streamSize(object: PDFObject | undefined) {
    const resolved = object ? context.lookup(object) : undefined;
    if (resolved instanceof PDFRawStream) return resolved.contents.length;
    return resolved instanceof PDFStream ? resolved.getContentsSize() : 0;
  }

  function resourceId(object: PDFObject) {
    return object instanceof PDFRef ? object.toString() : undefined;
  }

  function collect<ResourceContextType extends PDFContext>(
    resourceContext: Readonly<ResourceContextType>,
    resources: PDFObject | undefined,
    found: Map<string, number>,
    depth: number,
  ) {
    const dictionary = resources ? resourceContext.lookup(resources) : undefined;
    if (!(dictionary instanceof PDFDict) || depth > maximumDepth) return;
    const fonts = dictionary.lookupMaybe(PDFName.of("Font"), PDFDict);
    for (const [, fontReference] of fonts?.entries() ?? []) {
      const font = context.lookup(fontReference);
      if (!(font instanceof PDFDict)) continue;
      const descendant = font.lookupMaybe(PDFName.of("DescendantFonts"), PDFArray)?.lookup(0);
      const owner = descendant instanceof PDFDict ? descendant : font;
      const descriptor = owner.lookupMaybe(PDFName.of("FontDescriptor"), PDFDict);
      for (const key of ["FontFile", "FontFile2", "FontFile3"]) {
        const file = descriptor?.get(PDFName.of(key));
        const id = file ? resourceId(file) : undefined;
        if (file && hasText(id)) found.set(id, streamSize(file));
      }
    }
    const xObjects = dictionary.lookupMaybe(PDFName.of("XObject"), PDFDict);
    for (const [, reference] of xObjects?.entries() ?? []) {
      const id = resourceId(reference);
      if (!hasText(id) || found.has(id)) continue;
      found.set(id, streamSize(reference));
      const xObject = context.lookup(reference);
      if (xObject instanceof PDFStream) {
        collect(resourceContext, xObject.dict.get(PDFName.of("Resources")), found, depth + 1);
      }
    }
  }

  return document.getPages().map(function measurePage<
    PageType extends ReturnType<typeof document.getPages>[number],
  >(page: ReadonlyValue<PageType>) {
    const contents = page.node.get(PDFName.of("Contents"));
    const resolvedContents = contents ? context.lookup(contents) : undefined;
    const contentBytes =
      resolvedContents instanceof PDFArray
        ? resolvedContents.asArray().reduce(function sum(total, entry) {
            return total + streamSize(entry);
          }, 0)
        : streamSize(contents);
    const resources = new Map<string, number>();
    collect(context, page.node.Resources(), resources, 0);
    return { contentBytes, resources };
  });
}
