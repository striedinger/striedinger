import type * as PdfLibModule from "pdf-lib";
import type { PDFContext, PDFDict, PDFObject, PDFRawStream, PDFRef } from "pdf-lib";

import type { BitsPerComponent, ImageSamples, SampleColorSpace } from "./decode-image-samples";

import { processBatch } from "../../../../../../lib/batch";
import { hasText } from "../../../../../../lib/values";
import {
  getComponentCount,
  resampleChannel,
  samplesToRgba,
  stencilToRgba,
  undoPredictor,
} from "./decode-image-samples";
import { encodePixelsAsPng } from "./encode-pixels";

export interface ExtractedImage {
  readonly blob: Blob | undefined;
  readonly colorSpace: string;
  readonly encodedSize: number;
  readonly filters: readonly string[];
  readonly height: number;
  readonly id: string;
  readonly isOriginalJpeg: boolean;
  readonly pageNumbers: readonly number[];
  readonly width: number;
}

type PdfLib = typeof PdfLibModule;

const decodableFilters = new Set([
  "FlateDecode",
  "LZWDecode",
  "ASCIIHexDecode",
  "ASCII85Decode",
  "RunLengthDecode",
]);
const maximumWalkDepth = 12;
const maximumPixels = 60_000_000;

function nameOf<PdfType extends PdfLib>(pdf: Readonly<PdfType>, object: PDFObject | undefined) {
  return object instanceof pdf.PDFName ? object.decodeText() : undefined;
}

function numberOf<PdfType extends PdfLib>(pdf: Readonly<PdfType>, object: PDFObject | undefined) {
  return object instanceof pdf.PDFNumber ? object.asNumber() : undefined;
}

function readFilters<PdfType extends PdfLib, DictType extends PDFDict>(
  pdf: Readonly<PdfType>,
  dict: Readonly<DictType>,
) {
  const filter = dict.lookup(pdf.PDFName.of("Filter"));
  if (filter instanceof pdf.PDFArray) {
    return filter.asArray().flatMap(function filterName(entry) {
      const name = nameOf(pdf, entry);
      return hasText(name) ? [name] : [];
    });
  }
  const name = nameOf(pdf, filter);
  return hasText(name) ? [name] : [];
}

function describeColorSpace<PdfType extends PdfLib, ContextType extends PDFContext>(
  pdf: Readonly<PdfType>,
  context: Readonly<ContextType>,
  object: PDFObject | undefined,
): string {
  const resolved = object ? context.lookup(object) : undefined;
  const name = nameOf(pdf, resolved);
  if (hasText(name)) return name;
  if (!(resolved instanceof pdf.PDFArray)) return "DeviceGray";
  const family = nameOf(pdf, resolved.lookup(0)) ?? "Unknown";
  if (family === "Indexed") return `Indexed (${describeColorSpace(pdf, context, resolved.get(1))})`;
  if (family === "ICCBased") {
    const profile = resolved.lookup(1);
    const components =
      profile instanceof pdf.PDFStream
        ? numberOf(pdf, profile.dict.lookup(pdf.PDFName.of("N")))
        : 0;
    return `ICCBased (${components === 1 ? "Gray" : components === 4 ? "CMYK" : "RGB"})`;
  }
  return family;
}

function readStringBytes<PdfType extends PdfLib>(
  pdf: Readonly<PdfType>,
  object: PDFObject | undefined,
): Uint8Array | undefined {
  if (object instanceof pdf.PDFString || object instanceof pdf.PDFHexString)
    return object.asBytes();
  if (object instanceof pdf.PDFRawStream) return pdf.decodePDFRawStream(object).decode();
  return undefined;
}

function resolveBaseSpace<PdfType extends PdfLib, ContextType extends PDFContext>(
  pdf: Readonly<PdfType>,
  context: Readonly<ContextType>,
  object: PDFObject | undefined,
): "gray" | "rgb" | "cmyk" | undefined {
  const resolved = object ? context.lookup(object) : undefined;
  const name = nameOf(pdf, resolved);
  if (name === "DeviceGray" || name === "CalGray" || name === "G") return "gray";
  if (name === "DeviceRGB" || name === "CalRGB" || name === "RGB") return "rgb";
  if (name === "DeviceCMYK" || name === "CMYK") return "cmyk";
  if (resolved instanceof pdf.PDFArray) {
    const family = nameOf(pdf, resolved.lookup(0));
    if (family === "CalGray") return "gray";
    if (family === "CalRGB") return "rgb";
    if (family === "ICCBased") {
      const profile = resolved.lookup(1);
      const components =
        profile instanceof pdf.PDFStream
          ? numberOf(pdf, profile.dict.lookup(pdf.PDFName.of("N")))
          : undefined;
      if (components === 1) return "gray";
      if (components === 3) return "rgb";
      if (components === 4) return "cmyk";
    }
  }
  return undefined;
}

function resolveColorSpace<PdfType extends PdfLib, ContextType extends PDFContext>(
  pdf: Readonly<PdfType>,
  context: Readonly<ContextType>,
  object: PDFObject | undefined,
): SampleColorSpace | undefined {
  const base = resolveBaseSpace(pdf, context, object);
  if (base) return { kind: base };
  const resolved = object ? context.lookup(object) : undefined;
  if (!(resolved instanceof pdf.PDFArray)) return undefined;
  const family = nameOf(pdf, resolved.lookup(0));
  if (family !== "Indexed" && family !== "I") return undefined;
  const indexedBase = resolveBaseSpace(pdf, context, resolved.get(1));
  const highest = numberOf(pdf, resolved.lookup(2));
  const lookup = readStringBytes(pdf, resolved.lookup(3));
  if (!indexedBase || highest === undefined || !lookup) return undefined;
  return { base: indexedBase, highest, kind: "indexed", lookup };
}

function decodeStreamData<PdfType extends PdfLib, StreamType extends PDFRawStream>(
  pdf: Readonly<PdfType>,
  stream: Readonly<StreamType>,
  colors: number,
  bits: number,
): Uint8Array | undefined {
  const filters = readFilters(pdf, stream.dict);
  if (!filters.every((filter) => decodableFilters.has(filter))) return undefined;
  let data = filters.length === 0 ? stream.contents : pdf.decodePDFRawStream(stream).decode();
  const parameters = stream.dict.lookup(pdf.PDFName.of("DecodeParms"));
  const lastParameters =
    parameters instanceof pdf.PDFArray ? parameters.lookup(parameters.size() - 1) : parameters;
  if (lastParameters instanceof pdf.PDFDict) {
    const predictor = numberOf(pdf, lastParameters.lookup(pdf.PDFName.of("Predictor"))) ?? 1;
    const unpredicted = undoPredictor(data, {
      bitsPerComponent:
        numberOf(pdf, lastParameters.lookup(pdf.PDFName.of("BitsPerComponent"))) ?? bits,
      colors: numberOf(pdf, lastParameters.lookup(pdf.PDFName.of("Colors"))) ?? colors,
      columns: numberOf(pdf, lastParameters.lookup(pdf.PDFName.of("Columns"))) ?? 1,
      predictor,
    });
    if (!unpredicted) return undefined;
    data = unpredicted;
  }
  return data;
}

function readNumbers<PdfType extends PdfLib>(
  pdf: Readonly<PdfType>,
  object: PDFObject | undefined,
): number[] | undefined {
  if (!(object instanceof pdf.PDFArray)) return undefined;
  return object.asArray().map(function toNumber(entry) {
    return numberOf(pdf, entry) ?? 0;
  });
}

function isBitsPerComponent(bits: number): bits is BitsPerComponent {
  return bits === 1 || bits === 2 || bits === 4 || bits === 8 || bits === 16;
}

function readSoftMask<PdfType extends PdfLib, ImageType extends PDFDict>(
  pdf: Readonly<PdfType>,
  image: Readonly<ImageType>,
  width: number,
  height: number,
): Uint8Array | undefined {
  const mask = image.lookup(pdf.PDFName.of("SMask"));
  if (!(mask instanceof pdf.PDFRawStream)) return undefined;
  const maskWidth = numberOf(pdf, mask.dict.lookup(pdf.PDFName.of("Width"))) ?? 0;
  const maskHeight = numberOf(pdf, mask.dict.lookup(pdf.PDFName.of("Height"))) ?? 0;
  const bits = numberOf(pdf, mask.dict.lookup(pdf.PDFName.of("BitsPerComponent"))) ?? 8;
  if (!isBitsPerComponent(bits) || maskWidth * maskHeight === 0) return undefined;
  const data = decodeStreamData(pdf, mask, 1, bits);
  if (!data) return undefined;
  const gray = samplesToRgba({
    bitsPerComponent: bits,
    colorSpace: { kind: "gray" },
    data,
    decode: readNumbers(pdf, mask.dict.lookup(pdf.PDFName.of("Decode"))),
    height: maskHeight,
    width: maskWidth,
  });
  const channel = new Uint8Array(maskWidth * maskHeight);
  for (let index = 0; index < channel.length; index += 1) channel[index] = gray[index * 4] ?? 255;
  return resampleChannel(channel, { height: maskHeight, width: maskWidth }, { height, width });
}

function decodeImage<
  PdfType extends PdfLib,
  ContextType extends PDFContext,
  StreamType extends PDFRawStream,
>(
  pdf: Readonly<PdfType>,
  context: Readonly<ContextType>,
  stream: Readonly<StreamType>,
): Promise<Blob> | undefined {
  const { dict } = stream;
  const width = numberOf(pdf, dict.lookup(pdf.PDFName.of("Width"))) ?? 0;
  const height = numberOf(pdf, dict.lookup(pdf.PDFName.of("Height"))) ?? 0;
  if (width * height === 0 || width * height > maximumPixels) return undefined;
  const decode = readNumbers(pdf, dict.lookup(pdf.PDFName.of("Decode")));
  if (dict.lookup(pdf.PDFName.of("ImageMask")) === pdf.PDFBool.True) {
    const data = decodeStreamData(pdf, stream, 1, 1);
    return data
      ? encodePixelsAsPng(stencilToRgba(data, width, height, decode?.[0] === 1), width, height)
      : undefined;
  }
  const bits = numberOf(pdf, dict.lookup(pdf.PDFName.of("BitsPerComponent"))) ?? 8;
  const colorSpace = resolveColorSpace(pdf, context, dict.get(pdf.PDFName.of("ColorSpace")));
  if (!colorSpace || !isBitsPerComponent(bits)) return undefined;
  const data = decodeStreamData(pdf, stream, getComponentCount(colorSpace), bits);
  if (!data) return undefined;
  const samples: ImageSamples = { bitsPerComponent: bits, colorSpace, data, decode, height, width };
  const alpha = readSoftMask(pdf, dict, width, height);
  return encodePixelsAsPng(samplesToRgba(samples, alpha), width, height);
}

function collectPageImages<
  PdfType extends PdfLib,
  ContextType extends PDFContext,
  ResourcesType extends PDFDict,
>(
  pdf: Readonly<PdfType>,
  context: Readonly<ContextType>,
  resources: Readonly<ResourcesType> | undefined,
  found: Map<PDFRef, Set<number>>,
  pageNumber: number,
  visited: Set<Readonly<PDFDict>>,
  depth: number,
) {
  if (!resources || depth > maximumWalkDepth || visited.has(resources)) return;
  visited.add(resources);
  const xObjects = resources.lookupMaybe(pdf.PDFName.of("XObject"), pdf.PDFDict);
  for (const [, reference] of xObjects?.entries() ?? []) {
    const object = context.lookup(reference);
    if (!(reference instanceof pdf.PDFRef) || !(object instanceof pdf.PDFStream)) continue;
    const subtype = nameOf(pdf, object.dict.get(pdf.PDFName.of("Subtype")));
    if (subtype === "Image") {
      const pages = found.get(reference) ?? new Set<number>();
      pages.add(pageNumber);
      found.set(reference, pages);
    } else if (subtype === "Form") {
      collectPageImages(
        pdf,
        context,
        object.dict.lookupMaybe(pdf.PDFName.of("Resources"), pdf.PDFDict),
        found,
        pageNumber,
        visited,
        depth + 1,
      );
    }
  }
}

export async function extractPdfImages(
  bytes: Readonly<Uint8Array>,
  onImage: (image: ExtractedImage, index: number, total: number) => void,
  signal: Readonly<AbortSignal>,
) {
  const pdf = await import("pdf-lib");
  const document = await pdf.PDFDocument.load(bytes, {
    ignoreEncryption: true,
    throwOnInvalidObject: false,
    updateMetadata: false,
  });
  const { context } = document;
  const found = new Map<PDFRef, Set<number>>();
  for (const [index, page] of document.getPages().entries()) {
    collectPageImages(pdf, context, page.node.Resources(), found, index + 1, new Set(), 0);
  }
  const entries = [...found.entries()];
  for await (const [index, [reference, pages]] of processBatch(entries.entries())) {
    signal.throwIfAborted();
    const stream = context.lookup(reference);
    if (!(stream instanceof pdf.PDFRawStream)) continue;
    const { dict } = stream;
    const filters = readFilters(pdf, dict);
    const isJpeg = filters.length === 1 && filters[0] === "DCTDecode";
    const isMask = dict.lookup(pdf.PDFName.of("ImageMask")) === pdf.PDFBool.True;
    let blob: Blob | undefined;
    try {
      blob = isJpeg
        ? new Blob([stream.contents.slice()], { type: "image/jpeg" })
        : await decodeImage(pdf, context, stream);
    } catch {
      blob = undefined;
    }
    onImage(
      {
        blob,
        colorSpace: isMask
          ? "ImageMask"
          : describeColorSpace(pdf, context, dict.get(pdf.PDFName.of("ColorSpace"))),
        encodedSize: stream.contents.length,
        filters,
        height: numberOf(pdf, dict.lookup(pdf.PDFName.of("Height"))) ?? 0,
        id: `image-${reference.objectNumber}-${reference.generationNumber}`,
        isOriginalJpeg: isJpeg,
        pageNumbers: [...pages].toSorted((first, second) => first - second),
        width: numberOf(pdf, dict.lookup(pdf.PDFName.of("Width"))) ?? 0,
      },
      index,
      entries.length,
    );
  }
  return entries.length;
}
