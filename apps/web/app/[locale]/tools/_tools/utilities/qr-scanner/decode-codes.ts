import type { ReadonlyValue } from "../../../../../../lib/values";

import { loadImageBitmap } from "../../../../../../lib/tools/images";

export interface DetectedCode {
  readonly format: string;
  readonly rawValue: string;
}

interface BarcodeDetectorInstance {
  readonly detect: <SourceType extends ImageBitmapSource>(
    source: ReadonlyValue<SourceType>,
  ) => Promise<DetectedCode[]>;
}

interface BarcodeDetectorConstructor {
  readonly getSupportedFormats: () => Promise<string[]>;
  new (options?: { readonly formats?: readonly string[] }): BarcodeDetectorInstance;
}

const maximumDecodeSide = 1_280;

let detectorPromise: Promise<BarcodeDetectorInstance | undefined> | undefined;

async function createDetector(): Promise<BarcodeDetectorInstance | undefined> {
  const Detector = window.BarcodeDetector;
  if (!Detector) return undefined;
  try {
    const formats = await Detector.getSupportedFormats();
    return formats.length > 0 ? new Detector({ formats }) : undefined;
  } catch {
    return undefined;
  }
}

function getDetector() {
  detectorPromise ??= createDetector();
  return detectorPromise;
}

function getSourceSize<InputSourceType extends ImageBitmap | HTMLVideoElement>(
  source: ReadonlyValue<InputSourceType>,
) {
  return source instanceof HTMLVideoElement
    ? { width: source.videoWidth, height: source.videoHeight }
    : { width: source.width, height: source.height };
}

async function decodeWithJsQr<InputSourceType extends ImageBitmap | HTMLVideoElement>(
  source: ReadonlyValue<InputSourceType>,
): Promise<DetectedCode[]> {
  const { default: jsQR } = await import("jsqr");
  const { width, height } = getSourceSize(source);
  if (width === 0 || height === 0) return [];
  const scale = Math.min(1, maximumDecodeSide / Math.max(width, height));
  const canvas = new OffscreenCanvas(Math.round(width * scale), Math.round(height * scale));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) return [];
  context.drawImage(source, 0, 0, canvas.width, canvas.height);
  const { data } = context.getImageData(0, 0, canvas.width, canvas.height);
  const result = jsQR(data, canvas.width, canvas.height, { inversionAttempts: "attemptBoth" });
  return result ? [{ format: "qr_code", rawValue: result.data }] : [];
}

export async function detectCodes<InputSourceType extends ImageBitmap | HTMLVideoElement>(
  source: ReadonlyValue<InputSourceType>,
) {
  const detector = await getDetector();
  if (detector) {
    try {
      const codes = await detector.detect(source);
      return codes.map(function copyCode({ format, rawValue }) {
        return { format, rawValue };
      });
    } catch {
      return decodeWithJsQr(source);
    }
  }
  return decodeWithJsQr(source);
}

export async function decodeImageFile(file: Blob) {
  const bitmap = await loadImageBitmap(file);
  try {
    return await detectCodes(bitmap);
  } finally {
    bitmap.close();
  }
}

const formatNames: Readonly<Record<string, string>> = {
  aztec: "Aztec",
  code_128: "Code 128",
  code_39: "Code 39",
  code_93: "Code 93",
  codabar: "Codabar",
  data_matrix: "Data Matrix",
  ean_13: "EAN-13",
  ean_8: "EAN-8",
  itf: "ITF",
  pdf417: "PDF417",
  qr_code: "QR Code",
  upc_a: "UPC-A",
  upc_e: "UPC-E",
};

export function formatBarcodeName(format: string) {
  return formatNames[format] ?? format;
}

declare global {
  interface Window {
    readonly BarcodeDetector?: BarcodeDetectorConstructor;
  }
}
