import { PDFDocument } from "pdf-lib";
import { describe, expect, it, vi } from "vitest";

import { extractPdfImages, type ExtractedImage } from "./extract-pdf-images";

vi.mock(import("./encode-pixels"), () => ({
  createImageCanvas: vi.fn<() => OffscreenCanvas>(),
  encodePixelsAsPng: vi.fn<(pixels: Uint8ClampedArray) => Promise<Blob>>((pixels) =>
    Promise.resolve(new Blob([pixels.slice()], { type: "image/png" })),
  ),
}));

const jpegBytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 0xff, 0xd9]);

async function createPdfWithImages() {
  const document = await PDFDocument.create();
  const { context } = document;
  const image = { BitsPerComponent: 8, Subtype: "Image", Type: "XObject" };
  const rgb = context.register(
    context.flateStream(new Uint8Array([255, 0, 0, 0, 0, 255]), {
      ...image,
      ColorSpace: "DeviceRGB",
      Height: 1,
      Width: 2,
    }),
  );
  const jpeg = context.register(
    context.stream(jpegBytes, {
      ...image,
      ColorSpace: "DeviceRGB",
      Filter: "DCTDecode",
      Height: 4,
      Width: 4,
    }),
  );
  const jpx = context.register(
    context.stream(new Uint8Array([0, 0, 0, 12]), {
      ...image,
      Filter: "JPXDecode",
      Height: 3,
      Width: 3,
    }),
  );
  const first = document.addPage();
  first.node.newXObject("Im", rgb);
  first.node.newXObject("Im", jpeg);
  const second = document.addPage();
  second.node.newXObject("Im", jpeg);
  second.node.newXObject("Im", jpx);
  return document.save();
}

async function readBlob(blob: Blob | undefined) {
  return new Uint8Array(await (blob ?? new Blob()).arrayBuffer());
}

async function extract(bytes: Uint8Array) {
  const images: ExtractedImage[] = [];
  await extractPdfImages(
    bytes,
    function collect(image) {
      images.push(image);
    },
    new AbortController().signal,
  );
  return images;
}

describe("extractPdfImages", () => {
  it("lists each image once with the pages that use it", async () => {
    const images = await extract(await createPdfWithImages());
    expect(
      images.map(({ height, pageNumbers, width }) => ({ height, pageNumbers, width })),
    ).toEqual([
      { height: 1, pageNumbers: [1], width: 2 },
      { height: 4, pageNumbers: [1, 2], width: 4 },
      { height: 3, pageNumbers: [2], width: 3 },
    ]);
  });

  it("keeps JPEG bytes as stored", async () => {
    const [, jpeg] = await extract(await createPdfWithImages());
    expect(jpeg?.isOriginalJpeg).toBe(true);
    expect(await readBlob(jpeg?.blob)).toEqual(jpegBytes);
  });

  it("decodes Flate images and leaves other filters to pdf.js", async () => {
    const [rgb, , jpx] = await extract(await createPdfWithImages());
    expect(await readBlob(rgb?.blob)).toEqual(new Uint8Array([255, 0, 0, 255, 0, 0, 255, 255]));
    expect(jpx?.blob).toBeUndefined();
    expect(jpx?.filters).toEqual(["JPXDecode"]);
  });
});
