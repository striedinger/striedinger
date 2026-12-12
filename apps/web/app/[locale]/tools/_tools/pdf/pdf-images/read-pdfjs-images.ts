import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";

import { processBatch } from "../../../../../../lib/batch";
import { canvasToBlob } from "../../../../../../lib/tools/images";
import { isRecord } from "../../../../../../lib/values";
import { createImageCanvas } from "./encode-pixels";

interface PdfjsPageImage {
  readonly blob: Blob;
  readonly height: number;
  readonly width: number;
}

interface PdfjsImageObject {
  readonly bitmap?: ImageBitmap;
  readonly data?: Readonly<Uint8ClampedArray>;
  readonly height: number;
  readonly kind?: number;
  readonly width: number;
}

const grayscaleOneBit = 1;
const rgb24 = 2;

function getImageObject<PageType extends PDFPageProxy>(page: Readonly<PageType>, objectId: string) {
  const store = objectId.startsWith("g_") ? page.commonObjs : page.objs;
  return new Promise<PdfjsImageObject | undefined>(function waitForObject(resolve) {
    store.get(objectId, function receiveObject(value: unknown) {
      resolve(isImage(value) ? value : undefined);
    });
  });
}

function toRgba({
  data,
  height,
  kind,
  width,
}: PdfjsImageObject & { readonly data: Readonly<Uint8ClampedArray> }) {
  if (kind === undefined || kind === 3) return data;
  const pixels = new Uint8ClampedArray(width * height * 4);
  if (kind === rgb24) {
    for (let index = 0; index < width * height; index += 1) {
      pixels[index * 4] = data[index * 3] ?? 0;
      pixels[index * 4 + 1] = data[index * 3 + 1] ?? 0;
      pixels[index * 4 + 2] = data[index * 3 + 2] ?? 0;
      pixels[index * 4 + 3] = 255;
    }
  } else if (kind === grayscaleOneBit) {
    const rowBytes = Math.ceil(width / 8);
    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const bit = ((data[y * rowBytes + (x >> 3)] ?? 0) >> (7 - (x & 7))) & 1;
        const pixel = (y * width + x) * 4;
        pixels[pixel] = bit * 255;
        pixels[pixel + 1] = bit * 255;
        pixels[pixel + 2] = bit * 255;
        pixels[pixel + 3] = 255;
      }
    }
  }
  return pixels;
}

async function encodeImageObject(image: PdfjsImageObject): Promise<Blob | undefined> {
  const canvas = createImageCanvas(image.width, image.height);
  const context = canvas.getContext("2d");
  if (!context) return undefined;
  try {
    if (image.bitmap) context.drawImage(image.bitmap, 0, 0);
    else if (image.data) {
      context.putImageData(
        new ImageData(
          new Uint8ClampedArray(toRgba({ ...image, data: image.data })),
          image.width,
          image.height,
        ),
        0,
        0,
      );
    } else return undefined;
    return await canvasToBlob(canvas, "image/png");
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
}

export async function readPdfjsPageImages<DocumentType extends PDFDocumentProxy>(
  document: Readonly<DocumentType>,
  pageNumber: number,
) {
  const { OPS } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const page = await document.getPage(pageNumber);
  try {
    const operators = await page.getOperatorList();
    const objectIds = new Set<string>();
    for (const [index, operator] of operators.fnArray.entries()) {
      if (operator !== OPS.paintImageXObject && operator !== OPS.paintImageXObjectRepeat) continue;
      const args: unknown = operators.argsArray[index];
      if (!Array.isArray(args)) continue;
      const objectId: unknown = args[0];
      if (typeof objectId === "string") objectIds.add(objectId);
    }
    const images: PdfjsPageImage[] = [];
    for await (const objectId of processBatch(objectIds)) {
      const image = await getImageObject(page, objectId);

      const blob = image ? await encodeImageObject(image) : undefined;
      if (image && blob) images.push({ blob, height: image.height, width: image.width });
    }
    return images;
  } finally {
    page.cleanup();
  }
}

function isImage(value: unknown): value is PdfjsImageObject {
  return (
    isRecord(value) &&
    typeof value["height"] === "number" &&
    typeof value["width"] === "number" &&
    (value["kind"] === undefined || typeof value["kind"] === "number") &&
    (value["data"] === undefined || value["data"] instanceof Uint8ClampedArray) &&
    (value["bitmap"] === undefined || value["bitmap"] instanceof ImageBitmap)
  );
}
