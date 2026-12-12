import { canvasToBlob, loadImageBitmap } from "../../../../../../lib/tools/images";

export interface PdfImageAsset {
  readonly bytes: Readonly<Uint8Array>;
  readonly height: number;
  readonly type: "image/png" | "image/jpeg";
  readonly url: string;
  readonly width: number;
}

const maximumSide = 4096;

export async function readImageForPdf(file: Blob): Promise<PdfImageAsset> {
  const bitmap = await loadImageBitmap(file);
  try {
    const scale = Math.min(1, maximumSide / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, width, height);
    const keepJpeg = file.type === "image/jpeg" && scale === 1;
    const blob = keepJpeg ? file : await canvasToBlob(canvas, "image/png");
    const bytes = new Uint8Array(await blob.arrayBuffer());
    return {
      bytes,
      height,
      type: keepJpeg ? "image/jpeg" : "image/png",
      url: canvas.toDataURL("image/png"),
      width,
    };
  } finally {
    bitmap.close();
  }
}
