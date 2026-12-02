import type { PDFContext, PDFDocument, PDFObject, PDFPage } from "pdf-lib";

import {
  PDFArray,
  PDFBool,
  PDFDict,
  PDFDocument as PdfLibDocument,
  PDFHexString,
  PDFName,
  PDFNumber,
  PDFRawStream,
  PDFRef,
  PDFStream,
  PDFString,
} from "pdf-lib";

import { hasEncryptionDictionary } from "../shared/read-pdf-bytes";
import { decodePdfPermissions, describePdfEncryption, type PdfPermissions } from "./pdf-encryption";

export interface PdfBox {
  height: number;
  width: number;
  x: number;
  y: number;
}

export interface PdfPageInfo {
  artBox: PdfBox | undefined;
  bleedBox: PdfBox | undefined;
  cropBox: PdfBox | undefined;
  mediaBox: PdfBox;
  number: number;
  /** Clockwise, in degrees. */
  rotation: number;
  trimBox: PdfBox | undefined;
}

export interface PdfFontInfo {
  embedded: boolean;
  id: string;
  encoding: string | undefined;
  name: string;
  pages: number[];
  subset: boolean;
  type: string;
}

export interface PdfImageInfo {
  bitsPerComponent: number | undefined;
  bytes: number;
  colorSpace: string;
  filters: string[];
  height: number;
  id: string;
  pages: number[];
  width: number;
}

interface PdfAttachmentInfo {
  description: string | undefined;
  id: string;
  mimeType: string | undefined;
  name: string;
  size: number | undefined;
}

export interface PdfCount {
  count: number;
  name: string;
}

interface PdfEncryptionInfo {
  /** Such as `AES-256` or `RC4 40-bit`. */
  method: string;
  permissions: PdfPermissions;
}

export interface PdfSizeBreakdown {
  attachments: number;
  content: number;
  fonts: number;
  images: number;
  metadata: number;
  other: number;
}

export interface PdfInspection {
  annotations: PdfCount[];
  attachments: PdfAttachmentInfo[];
  colorSpaces: PdfCount[];
  document: {
    author: string | undefined;
    creationDate: Date | undefined;
    creator: string | undefined;
    encryption: PdfEncryptionInfo | undefined;
    formFieldCount: number;
    hasOutline: boolean;
    hasXfa: boolean;
    javaScriptActionCount: number;
    linearized: boolean;
    modificationDate: Date | undefined;
    pageCount: number;
    producer: string | undefined;
    tagged: boolean;
    title: string | undefined;
    version: string;
  };
  fonts: PdfFontInfo[];
  images: PdfImageInfo[];
  pages: PdfPageInfo[];
  size: PdfSizeBreakdown;
}

/** Bounds the work on documents with huge resource trees. */
const maximumWalkDepth = 12;

/**
 * Reads a PDF's structure: document facts, page boxes, fonts, images, color spaces,
 * annotations, attachments, and how its bytes divide between images, fonts, and content.
 * `bytes` are decrypted; `originalBytes` are the file as chosen, read for its encryption.
 */
export async function inspectPdf(
  bytes: Uint8Array,
  originalBytes: Uint8Array,
): Promise<PdfInspection> {
  const document = await PdfLibDocument.load(bytes, {
    ignoreEncryption: true,
    throwOnInvalidObject: false,
    updateMetadata: false,
  });
  const { context } = document;
  const pages = document.getPages();
  const fonts = new Map<PDFObject, PdfFontInfo>();
  const images = new Map<PDFObject, PdfImageInfo>();
  const colorSpaces = new Map<string, number>();
  const annotations = new Map<string, number>();
  const fontFileStreams = new Set<PDFObject>();
  const contentStreams = new Set<PDFObject>();

  for (const [index, page] of pages.entries()) {
    const pageNumber = index + 1;
    collectContentStreams(page, contentStreams);
    walkResources(context, page.node.Resources(), pageNumber, {
      colorSpaces,
      fontFileStreams,
      fonts,
      images,
      visited: new Set(),
    });
    for (const annotation of page.node.Annots()?.asArray() ?? []) {
      const subtype = nameOf(context.lookup(annotation, PDFDict).get(PDFName.of("Subtype")));
      if (subtype) increment(annotations, subtype);
    }
  }

  return {
    annotations: toCounts(annotations),
    attachments: readAttachments(document),
    colorSpaces: toCounts(colorSpaces),
    document: {
      author: readInfo(document, "getAuthor"),
      creationDate: readInfoDate(document, "getCreationDate"),
      creator: readInfo(document, "getCreator"),
      encryption: await readEncryption(originalBytes),
      formFieldCount: countFormFields(document),
      hasOutline: document.catalog.lookup(PDFName.of("Outlines")) instanceof PDFDict,
      hasXfa:
        document.catalog.lookupMaybe(PDFName.of("AcroForm"), PDFDict)?.has(PDFName.of("XFA")) ??
        false,
      javaScriptActionCount: countJavaScriptActions(context),
      linearized: isLinearized(originalBytes),
      modificationDate: readInfoDate(document, "getModificationDate"),
      pageCount: pages.length,
      producer: readInfo(document, "getProducer"),
      tagged: isTagged(document),
      title: readInfo(document, "getTitle"),
      version: readVersion(originalBytes, document),
    },
    fonts: [...fonts.values()],
    images: [...images.values()],
    pages: pages.map(readPageInfo),
    size: measureSize(context, { contentStreams, fontFileStreams }),
  };
}

interface ResourceCollections {
  colorSpaces: Map<string, number>;
  fontFileStreams: Set<PDFObject>;
  fonts: Map<PDFObject, PdfFontInfo>;
  images: Map<PDFObject, PdfImageInfo>;
  visited: Set<PDFObject>;
}

function walkResources(
  context: PDFContext,
  resources: PDFDict | undefined,
  pageNumber: number,
  collections: ResourceCollections,
  depth = 0,
) {
  if (!resources || depth > maximumWalkDepth || collections.visited.has(resources)) return;
  collections.visited.add(resources);

  const fontDictionary = resources.lookupMaybe(PDFName.of("Font"), PDFDict);
  for (const [, fontReference] of fontDictionary?.entries() ?? []) {
    const font = context.lookup(fontReference);
    if (!(font instanceof PDFDict)) continue;
    const known = collections.fonts.get(fontReference);
    if (known) {
      addPage(known.pages, pageNumber);
      continue;
    }
    collections.fonts.set(fontReference, {
      ...readFont(context, font, pageNumber, collections),
      id: `font-${collections.fonts.size}`,
    });
  }

  const colorSpaceDictionary = resources.lookupMaybe(PDFName.of("ColorSpace"), PDFDict);
  for (const [, colorSpace] of colorSpaceDictionary?.entries() ?? []) {
    increment(collections.colorSpaces, describeColorSpace(context, colorSpace));
  }

  const xObjects = resources.lookupMaybe(PDFName.of("XObject"), PDFDict);
  for (const [, xObjectReference] of xObjects?.entries() ?? []) {
    const xObject = context.lookup(xObjectReference);
    if (!(xObject instanceof PDFStream)) continue;
    const subtype = nameOf(xObject.dict.get(PDFName.of("Subtype")));
    if (subtype === "Image") {
      const known = collections.images.get(xObjectReference);
      if (known) {
        addPage(known.pages, pageNumber);
        continue;
      }
      const image = {
        ...readImage(context, xObject, pageNumber),
        id: `image-${collections.images.size}`,
      };
      increment(collections.colorSpaces, image.colorSpace);
      collections.images.set(xObjectReference, image);
    } else if (subtype === "Form") {
      walkResources(
        context,
        xObject.dict.lookupMaybe(PDFName.of("Resources"), PDFDict),
        pageNumber,
        collections,
        depth + 1,
      );
    }
  }
}

function readFont(
  context: PDFContext,
  font: PDFDict,
  pageNumber: number,
  collections: ResourceCollections,
): Omit<PdfFontInfo, "id"> {
  const name = nameOf(font.get(PDFName.of("BaseFont"))) ?? nameOf(font.get(PDFName.of("Name")));
  const subtype = nameOf(font.get(PDFName.of("Subtype"))) ?? "Unknown";
  const descendant = font.lookupMaybe(PDFName.of("DescendantFonts"), PDFArray)?.lookup(0);
  const descriptorOwner = descendant instanceof PDFDict ? descendant : font;
  const descriptor = descriptorOwner.lookupMaybe(PDFName.of("FontDescriptor"), PDFDict);
  const fontFiles = ["FontFile", "FontFile2", "FontFile3"].flatMap(function findFontFile(key) {
    const reference = descriptor?.get(PDFName.of(key));
    return reference ? [reference] : [];
  });
  for (const fontFile of fontFiles) collections.fontFileStreams.add(fontFile);
  const descendantType =
    descendant instanceof PDFDict ? nameOf(descendant.get(PDFName.of("Subtype"))) : undefined;
  const fontName = name ?? "—";
  if (subtype === "Type3") {
    walkResources(
      context,
      font.lookupMaybe(PDFName.of("Resources"), PDFDict),
      pageNumber,
      collections,
      1,
    );
  }
  return {
    embedded: fontFiles.length > 0 || subtype === "Type3",
    encoding: nameOf(font.get(PDFName.of("Encoding"))),
    name: fontName.replace(/^[A-Z]{6}\+/, ""),
    pages: [pageNumber],
    subset: /^[A-Z]{6}\+/.test(fontName),
    type: descendantType ? `${subtype} (${descendantType})` : subtype,
  };
}

function readImage(
  context: PDFContext,
  image: PDFStream,
  pageNumber: number,
): Omit<PdfImageInfo, "id"> {
  const { dict } = image;
  const filter = dict.lookup(PDFName.of("Filter"));
  const filters =
    filter instanceof PDFArray
      ? filter.asArray().flatMap(function readFilterName(entry) {
          const name = nameOf(entry);
          return name ? [name] : [];
        })
      : filter
        ? [nameOf(filter) ?? ""]
        : [];
  const isMask = dict.lookup(PDFName.of("ImageMask")) instanceof PDFBool;
  return {
    bitsPerComponent: numberOf(dict.lookup(PDFName.of("BitsPerComponent"))),
    bytes: image instanceof PDFRawStream ? image.contents.length : image.getContentsSize(),
    colorSpace: isMask
      ? "ImageMask"
      : filters.includes("JPXDecode") && !dict.has(PDFName.of("ColorSpace"))
        ? "JPX"
        : describeColorSpace(context, dict.get(PDFName.of("ColorSpace"))),
    filters,
    height: numberOf(dict.lookup(PDFName.of("Height"))) ?? 0,
    pages: [pageNumber],
    width: numberOf(dict.lookup(PDFName.of("Width"))) ?? 0,
  };
}

/** Names a color space the way PDF writes it, such as `ICCBased (RGB)` or `Indexed (DeviceRGB)`. */
function describeColorSpace(context: PDFContext, colorSpace: PDFObject | undefined): string {
  const resolved = colorSpace ? context.lookup(colorSpace) : undefined;
  if (!resolved) return "DeviceGray";
  const name = nameOf(resolved);
  if (name) return name;
  if (!(resolved instanceof PDFArray)) return "Unknown";
  const family = nameOf(resolved.lookup(0)) ?? "Unknown";
  if (family === "ICCBased") {
    const profile = resolved.lookup(1);
    const components =
      profile instanceof PDFStream ? numberOf(profile.dict.lookup(PDFName.of("N"))) : undefined;
    const model =
      components === 1 ? "Gray" : components === 3 ? "RGB" : components === 4 ? "CMYK" : undefined;
    return model ? `ICCBased (${model})` : family;
  }
  if (family === "Indexed") {
    return `Indexed (${describeColorSpace(context, resolved.get(1))})`;
  }
  if (family === "Separation") {
    const colorant = nameOf(resolved.lookup(1));
    return colorant ? `Separation (${colorant})` : family;
  }
  return family;
}

function readPageInfo(page: PDFPage, index: number): PdfPageInfo {
  const { node } = page;
  return {
    artBox: node.ArtBox() ? page.getArtBox() : undefined,
    bleedBox: node.BleedBox() ? page.getBleedBox() : undefined,
    cropBox: node.CropBox() ? page.getCropBox() : undefined,
    mediaBox: page.getMediaBox(),
    number: index + 1,
    rotation: (((page.getRotation().angle % 360) + 360) % 360) as number,
    trimBox: node.TrimBox() ? page.getTrimBox() : undefined,
  };
}

function collectContentStreams(page: PDFPage, contentStreams: Set<PDFObject>) {
  const contents = page.node.get(PDFName.of("Contents"));
  if (contents instanceof PDFRef) {
    const resolved = page.doc.context.lookup(contents);
    if (resolved instanceof PDFArray) {
      for (const entry of resolved.asArray()) contentStreams.add(entry);
    } else {
      contentStreams.add(contents);
    }
  } else if (contents instanceof PDFArray) {
    for (const entry of contents.asArray()) contentStreams.add(entry);
  }
}

function measureSize(
  context: PDFContext,
  {
    contentStreams,
    fontFileStreams,
  }: { contentStreams: Set<PDFObject>; fontFileStreams: Set<PDFObject> },
): PdfSizeBreakdown {
  const size: PdfSizeBreakdown = {
    attachments: 0,
    content: 0,
    fonts: 0,
    images: 0,
    metadata: 0,
    other: 0,
  };
  for (const [reference, object] of context.enumerateIndirectObjects()) {
    if (!(object instanceof PDFStream)) {
      size.other += object.sizeInBytes();
      continue;
    }
    const length =
      object instanceof PDFRawStream ? object.contents.length : object.getContentsSize();
    const type = nameOf(object.dict.get(PDFName.of("Type")));
    const subtype = nameOf(object.dict.get(PDFName.of("Subtype")));
    if (subtype === "Image") size.images += length;
    else if (fontFileStreams.has(reference)) size.fonts += length;
    else if (contentStreams.has(reference) || subtype === "Form") size.content += length;
    else if (type === "Metadata") size.metadata += length;
    else if (type === "EmbeddedFile") size.attachments += length;
    else size.other += length;
  }
  return size;
}

function readAttachments(document: PDFDocument): PdfAttachmentInfo[] {
  return listAttachmentSpecs(document).map(function readAttachment({ name, spec }, index) {
    const stream = spec.lookupMaybe(PDFName.of("EF"), PDFDict)?.lookup(PDFName.of("F"));
    const parameters =
      stream instanceof PDFStream
        ? stream.dict.lookupMaybe(PDFName.of("Params"), PDFDict)
        : undefined;
    const mimeType =
      stream instanceof PDFStream ? nameOf(stream.dict.get(PDFName.of("Subtype"))) : undefined;
    return {
      description: textOf(spec.lookup(PDFName.of("Desc"))),
      id: `attachment-${index}`,
      mimeType: mimeType?.replaceAll("#2F", "/"),
      name,
      size: numberOf(parameters?.lookup(PDFName.of("Size"))),
    };
  });
}

/** The embedded files listed in the document's name tree, in order. */
function listAttachmentSpecs(document: PDFDocument) {
  const names = document.catalog.lookupMaybe(PDFName.of("Names"), PDFDict);
  const tree = names?.lookupMaybe(PDFName.of("EmbeddedFiles"), PDFDict);
  const specs: Array<{ name: string; spec: PDFDict }> = [];
  const visited = new Set<PDFDict>();

  function walk(node: PDFDict | undefined, depth: number) {
    if (!node || depth > maximumWalkDepth || visited.has(node)) return;
    visited.add(node);
    const entries = node.lookupMaybe(PDFName.of("Names"), PDFArray)?.asArray() ?? [];
    for (let index = 0; index + 1 < entries.length; index += 2) {
      const spec = document.context.lookup(entries[index + 1]);
      if (!(spec instanceof PDFDict)) continue;
      const name =
        textOf(spec.lookup(PDFName.of("UF"))) ??
        textOf(spec.lookup(PDFName.of("F"))) ??
        textOf(document.context.lookup(entries[index])) ??
        "attachment";
      specs.push({ name, spec });
    }
    for (const kid of node.lookupMaybe(PDFName.of("Kids"), PDFArray)?.asArray() ?? []) {
      const kidNode = document.context.lookup(kid);
      if (kidNode instanceof PDFDict) walk(kidNode, depth + 1);
    }
  }

  walk(tree, 0);
  return specs;
}

function countFormFields(document: PDFDocument) {
  const form = document.catalog.lookupMaybe(PDFName.of("AcroForm"), PDFDict);
  const visited = new Set<PDFObject>();
  function count(fields: PDFArray | undefined, depth: number): number {
    if (!fields || depth > maximumWalkDepth) return 0;
    let total = 0;
    for (const fieldReference of fields.asArray()) {
      if (visited.has(fieldReference)) continue;
      visited.add(fieldReference);
      const field = document.context.lookup(fieldReference);
      if (!(field instanceof PDFDict)) continue;
      const kids = field.lookupMaybe(PDFName.of("Kids"), PDFArray);
      const kidsAreFields = kids?.asArray().some(function hasFieldName(kid) {
        const kidField = document.context.lookup(kid);
        return kidField instanceof PDFDict && kidField.has(PDFName.of("T"));
      });
      total += kids && kidsAreFields ? count(kids, depth + 1) : 1;
    }
    return total;
  }
  return count(form?.lookupMaybe(PDFName.of("Fields"), PDFArray), 0);
}

function countJavaScriptActions(context: PDFContext) {
  let count = 0;
  const javaScript = PDFName.of("JavaScript");
  const actionType = PDFName.of("S");
  function visit(object: PDFObject, depth: number) {
    if (depth > 4) return;
    const dictionary = object instanceof PDFStream ? object.dict : object;
    if (dictionary instanceof PDFDict) {
      if (dictionary.get(actionType) === javaScript) count += 1;
      for (const [, value] of dictionary.entries()) visit(value, depth + 1);
    } else if (dictionary instanceof PDFArray) {
      for (const value of dictionary.asArray()) visit(value, depth + 1);
    }
  }
  for (const [, object] of context.enumerateIndirectObjects()) visit(object, 0);
  return count;
}

function isTagged(document: PDFDocument) {
  const markInfo = document.catalog.lookupMaybe(PDFName.of("MarkInfo"), PDFDict);
  const marked = markInfo?.lookup(PDFName.of("Marked"));
  return (
    (marked instanceof PDFBool && marked.asBoolean()) ||
    document.catalog.has(PDFName.of("StructTreeRoot"))
  );
}

const headerDecoder = new TextDecoder("latin1");

function readVersion(originalBytes: Uint8Array, document: PDFDocument) {
  const header = headerDecoder.decode(originalBytes.subarray(0, 1024));
  const headerVersion = /%PDF-(\d\.\d)/.exec(header)?.[1] ?? "";
  const catalogVersion = nameOf(document.catalog.get(PDFName.of("Version")));
  return catalogVersion && catalogVersion > headerVersion ? catalogVersion : headerVersion;
}

function isLinearized(originalBytes: Uint8Array) {
  return headerDecoder.decode(originalBytes.subarray(0, 1024)).includes("/Linearized");
}

async function readEncryption(originalBytes: Uint8Array) {
  if (!hasEncryptionDictionary(originalBytes)) return undefined;
  const original = await PdfLibDocument.load(originalBytes, {
    ignoreEncryption: true,
    throwOnInvalidObject: false,
    updateMetadata: false,
  });
  const encrypt = original.context.lookup(original.context.trailerInfo.Encrypt);
  if (!(encrypt instanceof PDFDict)) return undefined;
  const version = numberOf(encrypt.lookup(PDFName.of("V"))) ?? 0;
  const revision = numberOf(encrypt.lookup(PDFName.of("R"))) ?? 2;
  const cryptFilters = encrypt.lookupMaybe(PDFName.of("CF"), PDFDict);
  const standardFilter = cryptFilters?.lookupMaybe(PDFName.of("StdCF"), PDFDict);
  return {
    method: describePdfEncryption({
      cryptFilterMethod: nameOf(standardFilter?.get(PDFName.of("CFM"))),
      filter: nameOf(encrypt.get(PDFName.of("Filter"))) ?? "Standard",
      keyLength: numberOf(encrypt.lookup(PDFName.of("Length"))),
      version,
    }),
    permissions: decodePdfPermissions(numberOf(encrypt.lookup(PDFName.of("P"))) ?? -1, revision),
  };
}

function readInfo(
  document: PDFDocument,
  getter: "getAuthor" | "getCreator" | "getProducer" | "getTitle",
) {
  if (document.context.trailerInfo.Info === undefined) return undefined;
  try {
    const value = document[getter]();
    return value === "" ? undefined : value;
  } catch {
    return undefined;
  }
}

function readInfoDate(document: PDFDocument, getter: "getCreationDate" | "getModificationDate") {
  if (document.context.trailerInfo.Info === undefined) return undefined;
  try {
    return document[getter]();
  } catch {
    return undefined;
  }
}

function nameOf(object: PDFObject | undefined) {
  return object instanceof PDFName ? object.decodeText() : undefined;
}

function numberOf(object: PDFObject | undefined) {
  return object instanceof PDFNumber ? object.asNumber() : undefined;
}

function textOf(object: PDFObject | undefined) {
  return object instanceof PDFString || object instanceof PDFHexString
    ? object.decodeText()
    : undefined;
}

function addPage(pages: number[], pageNumber: number) {
  if (pages.at(-1) !== pageNumber) pages.push(pageNumber);
}

function increment(counts: Map<string, number>, name: string) {
  counts.set(name, (counts.get(name) ?? 0) + 1);
}

function toCounts(counts: Map<string, number>): PdfCount[] {
  return [...counts]
    .map(function toCount([name, count]) {
      return { count, name };
    })
    .toSorted(function byCount(first, second) {
      return second.count - first.count || first.name.localeCompare(second.name);
    });
}

/** Reads the bytes of the embedded file at `index` in `listAttachmentSpecs` order. */
export async function extractPdfAttachment(bytes: Uint8Array, index: number) {
  const { decodePDFRawStream } = await import("pdf-lib");
  const document = await PdfLibDocument.load(bytes, {
    ignoreEncryption: true,
    throwOnInvalidObject: false,
    updateMetadata: false,
  });
  const attachment = listAttachmentSpecs(document).at(index);
  const stream = attachment?.spec.lookupMaybe(PDFName.of("EF"), PDFDict)?.lookup(PDFName.of("F"));
  if (!(stream instanceof PDFRawStream)) throw new TypeError("The attachment could not be read.");
  return decodePDFRawStream(stream).decode();
}
