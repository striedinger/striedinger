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

import { hasText } from "../../../../../../lib/values";
import { hasEncryptionDictionary } from "../shared/read-pdf-bytes";
import { decodePdfPermissions, describePdfEncryption, type PdfPermissions } from "./pdf-encryption";

export interface PdfBox {
  readonly height: number;
  readonly width: number;
  readonly x: number;
  readonly y: number;
}

export interface PdfPageInfo {
  readonly artBox: PdfBox | undefined;
  readonly bleedBox: PdfBox | undefined;
  readonly cropBox: PdfBox | undefined;
  readonly mediaBox: PdfBox;
  readonly number: number;
  readonly rotation: number;
  readonly trimBox: PdfBox | undefined;
}

export interface PdfFontInfo {
  readonly embedded: boolean;
  readonly id: string;
  readonly encoding: string | undefined;
  readonly name: string;
  readonly pages: number[];
  readonly subset: boolean;
  readonly type: string;
}

export interface PdfImageInfo {
  readonly bitsPerComponent: number | undefined;
  readonly bytes: number;
  readonly colorSpace: string;
  readonly filters: readonly string[];
  readonly height: number;
  readonly id: string;
  readonly pages: number[];
  readonly width: number;
}

interface PdfAttachmentInfo {
  readonly description: string | undefined;
  readonly id: string;
  readonly mimeType: string | undefined;
  readonly name: string;
  readonly size: number | undefined;
}

export interface PdfCount {
  readonly count: number;
  readonly name: string;
}

interface PdfEncryptionInfo {
  readonly method: string;
  readonly permissions: PdfPermissions;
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
  readonly annotations: readonly PdfCount[];
  readonly attachments: readonly PdfAttachmentInfo[];
  readonly colorSpaces: readonly PdfCount[];
  readonly document: {
    readonly author: string | undefined;
    readonly creationDate: Date | undefined;
    readonly creator: string | undefined;
    readonly encryption: PdfEncryptionInfo | undefined;
    readonly formFieldCount: number;
    readonly hasOutline: boolean;
    readonly hasXfa: boolean;
    readonly javaScriptActionCount: number;
    readonly linearized: boolean;
    readonly modificationDate: Date | undefined;
    readonly pageCount: number;
    readonly producer: string | undefined;
    readonly tagged: boolean;
    readonly title: string | undefined;
    readonly version: string;
  };
  readonly fonts: readonly PdfFontInfo[];
  readonly images: readonly PdfImageInfo[];
  readonly pages: readonly PdfPageInfo[];
  readonly size: PdfSizeBreakdown;
}

const maximumWalkDepth = 12;

export async function inspectPdf(
  bytes: Readonly<Uint8Array>,
  originalBytes: Readonly<Uint8Array>,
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
      if (hasText(subtype)) increment(annotations, subtype);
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
    pages: pages.map(function mapReadPageInfo<EntryValueType extends PDFPage>(
      entryValue: Readonly<EntryValueType>,
      position: number,
    ) {
      return readPageInfo(entryValue, position);
    }),
    size: measureSize(context, { contentStreams, fontFileStreams }),
  };
}

interface ResourceCollections {
  readonly colorSpaces: Map<string, number>;
  readonly fontFileStreams: Set<PDFObject>;
  readonly fonts: Map<PDFObject, PdfFontInfo>;
  readonly images: Map<PDFObject, PdfImageInfo>;
  readonly visited: Set<PDFObject>;
}

function walkResources<ContextType extends PDFContext, ResourcesType extends PDFDict>(
  context: Readonly<ContextType>,
  resources: Readonly<ResourcesType> | undefined,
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

function readFont<ContextType extends PDFContext, FontType extends PDFDict>(
  context: Readonly<ContextType>,
  font: Readonly<FontType>,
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
    name: fontName.replace(/^[A-Z]{6}\+/u, ""),
    pages: [pageNumber],
    subset: /^[A-Z]{6}\+/u.test(fontName),
    type: hasText(descendantType) ? `${subtype} (${descendantType})` : subtype,
  };
}

function readImage<ContextType extends PDFContext, ImageType extends PDFStream>(
  context: Readonly<ContextType>,
  image: Readonly<ImageType>,
  pageNumber: number,
): Omit<PdfImageInfo, "id"> {
  const { dict } = image;
  const filter = dict.lookup(PDFName.of("Filter"));
  const filters =
    filter instanceof PDFArray
      ? filter.asArray().flatMap(function readFilterName(entry) {
          const name = nameOf(entry);
          return hasText(name) ? [name] : [];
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

function describeColorSpace<ContextType extends PDFContext>(
  context: Readonly<ContextType>,
  colorSpace: PDFObject | undefined,
): string {
  const resolved = colorSpace ? context.lookup(colorSpace) : undefined;
  if (!resolved) return "DeviceGray";
  const name = nameOf(resolved);
  if (hasText(name)) return name;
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
    return hasText(colorant) ? `Separation (${colorant})` : family;
  }
  return family;
}

function readPageInfo<PageType extends PDFPage>(
  page: Readonly<PageType>,
  index: number,
): PdfPageInfo {
  const { node } = page;
  return {
    artBox: node.ArtBox() ? page.getArtBox() : undefined,
    bleedBox: node.BleedBox() ? page.getBleedBox() : undefined,
    cropBox: node.CropBox() ? page.getCropBox() : undefined,
    mediaBox: page.getMediaBox(),
    number: index + 1,
    rotation: ((page.getRotation().angle % 360) + 360) % 360,
    trimBox: node.TrimBox() ? page.getTrimBox() : undefined,
  };
}

function collectContentStreams<PageType extends PDFPage>(
  page: Readonly<PageType>,
  contentStreams: Set<PDFObject>,
) {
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

function measureSize<ContextType extends PDFContext>(
  context: Readonly<ContextType>,
  {
    contentStreams,
    fontFileStreams,
  }: { readonly contentStreams: Set<PDFObject>; readonly fontFileStreams: Set<PDFObject> },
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

function readAttachments<DocumentType extends PDFDocument>(
  document: Readonly<DocumentType>,
): PdfAttachmentInfo[] {
  return listAttachmentSpecs(document).map(function readAttachment<Spec extends PDFDict>(
    { name, spec }: { readonly name: string; readonly spec: Readonly<Spec> },
    index: number,
  ) {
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

function listAttachmentSpecs<DocumentType extends PDFDocument>(document: Readonly<DocumentType>) {
  const names = document.catalog.lookupMaybe(PDFName.of("Names"), PDFDict);
  const tree = names?.lookupMaybe(PDFName.of("EmbeddedFiles"), PDFDict);
  const specs: Array<{ readonly name: string; readonly spec: PDFDict }> = [];
  const visited = new Set<Readonly<PDFDict>>();

  function walk<NodeType extends PDFDict>(node: Readonly<NodeType> | undefined, depth: number) {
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

function countFormFields<DocumentType extends PDFDocument>(document: Readonly<DocumentType>) {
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
      total += kids && (kidsAreFields ?? false) ? count(kids, depth + 1) : 1;
    }
    return total;
  }
  return count(form?.lookupMaybe(PDFName.of("Fields"), PDFArray), 0);
}

function countJavaScriptActions<ContextType extends PDFContext>(context: Readonly<ContextType>) {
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

function isTagged<DocumentType extends PDFDocument>(document: Readonly<DocumentType>) {
  const markInfo = document.catalog.lookupMaybe(PDFName.of("MarkInfo"), PDFDict);
  const marked = markInfo?.lookup(PDFName.of("Marked"));
  return (
    (marked instanceof PDFBool && marked.asBoolean()) ||
    document.catalog.has(PDFName.of("StructTreeRoot"))
  );
}

const headerDecoder = new TextDecoder("latin1");

function readVersion<DocumentType extends PDFDocument>(
  originalBytes: Readonly<Uint8Array>,
  document: Readonly<DocumentType>,
) {
  const header = headerDecoder.decode(originalBytes.subarray(0, 1024));
  const headerVersion = /%PDF-(\d\.\d)/u.exec(header)?.[1] ?? "";
  const catalogVersion = nameOf(document.catalog.get(PDFName.of("Version")));
  return hasText(catalogVersion) && catalogVersion > headerVersion ? catalogVersion : headerVersion;
}

function isLinearized(originalBytes: Readonly<Uint8Array>) {
  return headerDecoder.decode(originalBytes.subarray(0, 1024)).includes("/Linearized");
}

async function readEncryption(
  originalBytes: Readonly<Uint8Array>,
): Promise<{ readonly method: string; readonly permissions: PdfPermissions } | undefined> {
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

function readInfo<DocumentType extends PDFDocument>(
  document: Readonly<DocumentType>,
  getter: "getAuthor" | "getCreator" | "getProducer" | "getTitle",
): string | undefined {
  if (document.context.trailerInfo.Info === undefined) return undefined;
  try {
    const value = document[getter]();
    return value === "" ? undefined : value;
  } catch {
    return undefined;
  }
}

function readInfoDate<DocumentType extends PDFDocument>(
  document: Readonly<DocumentType>,
  getter: "getCreationDate" | "getModificationDate",
): Date | undefined {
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

function addPage(pages: Readonly<Pick<number[], "push" | "at">>, pageNumber: number) {
  if (pages.at(-1) !== pageNumber) pages.push(pageNumber);
}

function increment(counts: Map<string, number>, name: string) {
  counts.set(name, (counts.get(name) ?? 0) + 1);
}

function toCounts(counts: Map<string, number>): PdfCount[] {
  return [...counts]
    .map(function toCount([name, count]: readonly [string, number]) {
      return { count, name };
    })
    .toSorted(function byCount(
      first: { readonly count: number; readonly name: string },
      second: { readonly count: number; readonly name: string },
    ) {
      return second.count - first.count || first.name.localeCompare(second.name);
    });
}

export async function extractPdfAttachment(bytes: Readonly<Uint8Array>, index: number) {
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
