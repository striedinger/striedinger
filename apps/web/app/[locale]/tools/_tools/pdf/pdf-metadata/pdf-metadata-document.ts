import type * as PdfLibModule from "pdf-lib";
import type { PDFDocument } from "pdf-lib";

export interface PdfInfoFields {
  readonly author: string;
  readonly creationDate: Date | undefined;
  readonly creator: string;
  readonly keywords: string;
  readonly modificationDate: Date | undefined;
  readonly producer: string;
  readonly subject: string;
  readonly title: string;
}

export interface PdfMetadata {
  readonly hasDocumentId: boolean;
  readonly info: PdfInfoFields;
  readonly xmp: string | undefined;
}

export interface PdfMetadataChanges {
  readonly info: PdfInfoFields;
  readonly removeAll: boolean;
  readonly removeDocumentId: boolean;
  readonly removeXmp: boolean;
}

type PdfLib = typeof PdfLibModule;

async function loadDocument(bytes: Readonly<Uint8Array>) {
  const { PDFDocument } = await import("pdf-lib");
  return PDFDocument.load(bytes, { throwOnInvalidObject: false, updateMetadata: false });
}

export async function readPdfMetadata(bytes: Readonly<Uint8Array>): Promise<PdfMetadata> {
  const document = await loadDocument(bytes);
  const hasInfo = document.context.trailerInfo.Info !== undefined;
  return {
    hasDocumentId: document.context.trailerInfo.ID !== undefined,
    info: {
      author: (hasInfo ? document.getAuthor() : undefined) ?? "",
      creationDate: hasInfo ? readDate(document, "getCreationDate") : undefined,
      creator: (hasInfo ? document.getCreator() : undefined) ?? "",
      keywords: (hasInfo ? document.getKeywords() : undefined) ?? "",
      modificationDate: hasInfo ? readDate(document, "getModificationDate") : undefined,
      producer: (hasInfo ? document.getProducer() : undefined) ?? "",
      subject: (hasInfo ? document.getSubject() : undefined) ?? "",
      title: (hasInfo ? document.getTitle() : undefined) ?? "",
    },
    xmp: await readXmp(document),
  };
}

function readDate<DocumentType extends PDFDocument>(
  document: Readonly<DocumentType>,
  getter: "getCreationDate" | "getModificationDate",
): Date | undefined {
  try {
    return document[getter]();
  } catch {
    return undefined;
  }
}

async function readXmp<DocumentType extends PDFDocument>(
  document: Readonly<DocumentType>,
): Promise<string | undefined> {
  const { PDFName, PDFRawStream, decodePDFRawStream } = await import("pdf-lib");
  const stream = document.catalog.lookup(PDFName.of("Metadata"));
  if (!(stream instanceof PDFRawStream)) return undefined;
  try {
    return new TextDecoder().decode(decodePDFRawStream(stream).decode());
  } catch {
    return undefined;
  }
}

export async function writePdfMetadata(
  bytes: Readonly<Uint8Array>,
  changes: PdfMetadataChanges,
): Promise<Uint8Array> {
  const document = await loadDocument(bytes);
  const pdfLib = await import("pdf-lib");
  const { PDFName, PDFRef } = pdfLib;
  const { context } = document;

  if (changes.removeAll || changes.removeXmp) {
    const metadataName = PDFName.of("Metadata");
    const xmpReference = document.catalog.get(metadataName);
    if (xmpReference instanceof PDFRef) context.delete(xmpReference);
    document.catalog.delete(metadataName);
  }

  if (changes.removeAll) {
    const infoReference = context.trailerInfo.Info;
    if (infoReference instanceof PDFRef) context.delete(infoReference);
    delete context.trailerInfo.Info;
  } else {
    writeInfo(document, changes.info, pdfLib);
  }

  if (changes.removeDocumentId) delete context.trailerInfo.ID;
  return document.save({ updateFieldAppearances: false });
}

function writeInfo<DocumentType extends PDFDocument, PdfLibType extends PdfLib>(
  document: Readonly<DocumentType>,
  info: PdfInfoFields,
  pdfLib: Readonly<PdfLibType>,
) {
  document.setTitle(info.title);
  document.setAuthor(info.author);
  document.setSubject(info.subject);
  document.setKeywords(info.keywords === "" ? [] : [info.keywords]);
  document.setCreator(info.creator);
  document.setProducer(info.producer);
  if (info.creationDate) document.setCreationDate(info.creationDate);
  if (info.modificationDate) document.setModificationDate(info.modificationDate);
  removeEmptyInfoEntries(document, pdfLib);
}

function removeEmptyInfoEntries<DocumentType extends PDFDocument, PdfLibType extends PdfLib>(
  document: Readonly<DocumentType>,
  pdfLib: Readonly<PdfLibType>,
) {
  const info = document.context.lookup(document.context.trailerInfo.Info);
  if (!(info instanceof pdfLib.PDFDict)) return;
  for (const [name, value] of info.entries()) {
    const isText = value instanceof pdfLib.PDFString || value instanceof pdfLib.PDFHexString;
    if (isText && value.decodeText() === "") info.delete(name);
  }
}

function pad(value: number) {
  return String(value).padStart(2, "0");
}

export function toDateTimeLocalValue(date: Date | undefined) {
  if (!date || Number.isNaN(date.getTime())) return "";
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function fromDateTimeLocalValue(value: string): Date | undefined {
  if (value === "") return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}
