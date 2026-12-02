import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";

import { canvasToBlob } from "../../../../../../lib/tools/images";
import { createImageCanvas } from "./encode-pixels";

/** An image pdf.js decoded while preparing a page. */
interface PdfjsPageImage {
  blob: Blob;
  height: number;
  width: number;
}

interface PdfjsImageObject {
  bitmap?: ImageBitmap;
  data?: Uint8ClampedArray;
  height: number;
  kind?: number;
  width: number;
}

const grayscaleOneBit = 1;
const rgb24 = 2;

function getImageObject(page: PDFPageProxy, objectId: string) {
  const store = objectId.startsWith("g_") ? page.commonObjs : page.objs;
  return new Promise<PdfjsImageObject | undefined>(function waitForObject(resolve) {
    (store as unknown as { get: (id: string, callback: (value: unknown) => void) => void }).get(
      objectId,
      function receiveObject(value) {
        resolve(value as PdfjsImageObject | undefined);
      },
    );
  });
}

function toRgba({ data, height, kind, width }: PdfjsImageObject & { data: Uint8ClampedArray }) {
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

async function encodeImageObject(image: PdfjsImageObject) {
  const canvas = createImageCanvas(image.width, image.height);
  const context = canvas.getContext("2d") as CanvasRenderingContext2D | null;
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

/**
 * Decodes the images a page paints through pdf.js, which reads every filter PDF allows,
 * including JPEG 2000, JBIG2, and CCITT fax. Images are returned in painting order, once each.
 */
export async function readPdfjsPageImages(document: PDFDocumentProxy, pageNumber: number) {
  const { OPS } = await import("pdfjs-dist/legacy/build/pdf.mjs");
  const page = await document.getPage(pageNumber);
  try {
    const operators = await page.getOperatorList();
    const objectIds = new Set<string>();
    for (const [index, operator] of operators.fnArray.entries()) {
      if (operator !== OPS.paintImageXObject && operator !== OPS.paintImageXObjectRepeat) continue;
      const [objectId] = operators.argsArray[index] as unknown[];
      if (typeof objectId === "string") objectIds.add(objectId);
    }
    const images: PdfjsPageImage[] = [];
    for (const objectId of objectIds) {
      // oxlint-disable-next-line no-await-in-loop -- Images are encoded one at a time to bound memory.
      const image = await getImageObject(page, objectId);
      // oxlint-disable-next-line no-await-in-loop -- Images are encoded one at a time to bound memory.
      const blob = image ? await encodeImageObject(image) : undefined;
      if (image && blob) images.push({ blob, height: image.height, width: image.width });
    }
    return images;
  } finally {
    page.cleanup();
  }
}
