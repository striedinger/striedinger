import {
  concatTransformationMatrix,
  drawObject,
  PDFArray,
  PDFButton,
  PDFCheckBox,
  PDFDict,
  PDFDocument,
  PDFDropdown,
  PDFName,
  PDFNumber,
  PDFOptionList,
  PDFRadioGroup,
  PDFRef,
  PDFSignature,
  PDFStream,
  PDFTextField,
  popGraphicsState,
  pushGraphicsState,
  type PDFField,
  type PDFPage,
} from "pdf-lib";

import type { PdfMatrix } from "../documents-shared/page-geometry";

import { replacePageWithImage } from "../documents-shared/replace-page-with-image";
import { getAppearanceTransform } from "./appearance-transform";

const fieldKinds = [
  "text",
  "checkbox",
  "radio",
  "dropdown",
  "list",
  "button",
  "signature",
] as const;

export type FieldKind = (typeof fieldKinds)[number];

/** What a document holds that flattening can turn into page content. */
export interface FlattenInventory {
  annotations: Readonly<Record<string, number>>;
  fields: Readonly<Record<FieldKind, number>>;
}

export interface FlattenOptions {
  annotations: boolean;
  forms: boolean;
}

export interface FlattenReport extends FlattenInventory {
  /** Annotations left interactive because they have no appearance to draw. */
  keptAnnotations: number;
  rasterizedPages: number;
}

/** A page drawn as an image, upright, with the size it displays at. */
export interface RasterizedPage {
  bytes: Uint8Array;
  height: number;
  width: number;
}

const keptSubtypes = new Set(["Link", "Widget", "Popup"]);
const hiddenFlags = 2 | 32;

/** Counts form fields by kind and annotations by subtype. */
export async function inventoryPdf(bytes: Uint8Array): Promise<FlattenInventory> {
  const document = await PDFDocument.load(bytes, { updateMetadata: false });
  return {
    annotations: countAnnotations(document),
    fields: countFields(document.getForm().getFields()),
  };
}

/**
 * Flattens a PDF in place: form fields become their current appearance, and annotations with
 * an appearance stream are drawn into the page content and removed. With `renderPage`, every
 * page is instead replaced by an image of itself, which flattens everything.
 */
export async function flattenPdf(
  bytes: Uint8Array,
  options: FlattenOptions,
  renderPage?: (pageIndex: number) => Promise<RasterizedPage>,
): Promise<{ bytes: Uint8Array; report: FlattenReport }> {
  const document = await PDFDocument.load(bytes, { updateMetadata: false });
  const form = document.getForm();
  const fields = countFields(form.getFields());
  const annotations = countAnnotations(document);
  const emptyFields = countFields([]);

  if (renderPage) {
    const pageCount = document.getPageCount();
    for (let pageIndex = 0; pageIndex < pageCount; pageIndex += 1) {
      // oxlint-disable-next-line no-await-in-loop -- One page at a time bounds canvas memory.
      const page = await renderPage(pageIndex);
      // oxlint-disable-next-line no-await-in-loop -- Pages are replaced in order.
      await replacePageWithImage(
        document,
        pageIndex,
        { bytes: page.bytes, type: "image/jpeg" },
        page,
      );
    }
    removeForm(document);
    return {
      bytes: await document.save(),
      report: { annotations, fields, keptAnnotations: 0, rasterizedPages: pageCount },
    };
  }

  if (options.forms && form.getFields().length > 0) {
    try {
      form.flatten();
    } catch {
      form.flatten({ updateFieldAppearances: false });
    }
  }
  let flattenedAnnotations: Record<string, number> = {};
  let keptAnnotations = 0;
  if (options.annotations) {
    const result = flattenAnnotations(document);
    flattenedAnnotations = result.flattened;
    keptAnnotations = result.kept;
  }
  return {
    bytes: await document.save(),
    report: {
      annotations: flattenedAnnotations,
      fields: options.forms ? fields : emptyFields,
      keptAnnotations,
      rasterizedPages: 0,
    },
  };
}

function countFields(fields: readonly PDFField[]): Record<FieldKind, number> {
  const counts: Record<FieldKind, number> = {
    button: 0,
    checkbox: 0,
    dropdown: 0,
    list: 0,
    radio: 0,
    signature: 0,
    text: 0,
  };
  for (const field of fields) counts[getFieldKind(field)] += 1;
  return counts;
}

function getFieldKind(field: PDFField): FieldKind {
  if (field instanceof PDFTextField) return "text";
  if (field instanceof PDFCheckBox) return "checkbox";
  if (field instanceof PDFRadioGroup) return "radio";
  if (field instanceof PDFDropdown) return "dropdown";
  if (field instanceof PDFOptionList) return "list";
  if (field instanceof PDFSignature) return "signature";
  if (field instanceof PDFButton) return "button";
  return "text";
}

function countAnnotations(document: PDFDocument) {
  const counts: Record<string, number> = {};
  for (const page of document.getPages()) {
    for (const annotation of getAnnotations(page)) {
      const subtype = getSubtype(annotation.dict);
      if (keptSubtypes.has(subtype)) continue;
      counts[subtype] = (counts[subtype] ?? 0) + 1;
    }
  }
  return counts;
}

function getAnnotations(page: PDFPage) {
  const annots = page.node.Annots();
  if (!annots) return [];
  const annotations: { dict: PDFDict; entry: ReturnType<PDFArray["get"]> }[] = [];
  for (let index = 0; index < annots.size(); index += 1) {
    const dict = annots.lookupMaybe(index, PDFDict);
    if (dict) annotations.push({ dict, entry: annots.get(index) });
  }
  return annotations;
}

function getSubtype(annotation: PDFDict) {
  return annotation.lookupMaybe(PDFName.of("Subtype"), PDFName)?.decodeText() ?? "Unknown";
}

function flattenAnnotations(document: PDFDocument) {
  const flattened: Record<string, number> = {};
  let kept = 0;
  let nameIndex = 0;
  for (const page of document.getPages()) {
    const annots = page.node.Annots();
    if (!annots) continue;
    const removals = new Set<ReturnType<PDFArray["get"]>>();
    for (const { dict, entry } of getAnnotations(page)) {
      const subtype = getSubtype(dict);
      if (subtype === "Link" || subtype === "Widget") continue;
      if (subtype === "Popup") {
        removals.add(entry);
        continue;
      }
      const flags = dict.lookupMaybe(PDFName.of("F"), PDFNumber)?.asNumber() ?? 0;
      if ((flags & hiddenFlags) !== 0) {
        removals.add(entry);
        continue;
      }
      const appearance = getNormalAppearance(document, dict);
      const rect = readNumbers(dict.lookupMaybe(PDFName.of("Rect"), PDFArray), 4);
      const boundingBox = appearance
        ? readNumbers(appearance.stream.dict.lookupMaybe(PDFName.of("BBox"), PDFArray), 4)
        : undefined;
      const matrix = appearance
        ? (readNumbers(appearance.stream.dict.lookupMaybe(PDFName.of("Matrix"), PDFArray), 6) ?? [
            1, 0, 0, 1, 0, 0,
          ])
        : undefined;
      const transform =
        rect && boundingBox && matrix
          ? getAppearanceTransform(
              boundingBox as [number, number, number, number],
              matrix as unknown as PdfMatrix,
              rect as [number, number, number, number],
            )
          : undefined;
      if (!appearance || !transform) {
        kept += 1;
        continue;
      }
      appearance.stream.dict.set(PDFName.of("Type"), PDFName.of("XObject"));
      appearance.stream.dict.set(PDFName.of("Subtype"), PDFName.of("Form"));
      nameIndex += 1;
      const name = page.node.newXObject(`FlatAnnot${nameIndex}`, appearance.ref);
      page.pushOperators(
        pushGraphicsState(),
        concatTransformationMatrix(...transform),
        drawObject(name),
        popGraphicsState(),
      );
      removals.add(entry);
      const popup = dict.get(PDFName.of("Popup"));
      if (popup) removals.add(popup);
      flattened[subtype] = (flattened[subtype] ?? 0) + 1;
    }
    for (let index = annots.size() - 1; index >= 0; index -= 1) {
      if (removals.has(annots.get(index))) annots.remove(index);
    }
  }
  return { flattened, kept };
}

function getNormalAppearance(document: PDFDocument, annotation: PDFDict) {
  const appearances = annotation.lookupMaybe(PDFName.of("AP"), PDFDict);
  const normal = appearances?.get(PDFName.of("N"));
  if (!normal) return undefined;
  let reference = normal;
  const resolved = document.context.lookup(normal);
  if (resolved instanceof PDFDict && !(resolved instanceof PDFStream)) {
    const state = annotation.lookupMaybe(PDFName.of("AS"), PDFName);
    const selected = state ? resolved.get(state) : undefined;
    if (!selected) return undefined;
    reference = selected;
  }
  if (!(reference instanceof PDFRef)) return undefined;
  const stream = document.context.lookup(reference);
  return stream instanceof PDFStream ? { ref: reference, stream } : undefined;
}

function readNumbers(array: PDFArray | undefined, length: number) {
  if (array?.size() !== length) return undefined;
  const numbers: number[] = [];
  for (let index = 0; index < length; index += 1) {
    const value = array.lookupMaybe(index, PDFNumber);
    if (!value) return undefined;
    numbers.push(value.asNumber());
  }
  return numbers;
}

function removeForm(document: PDFDocument) {
  document.catalog.delete(PDFName.of("AcroForm"));
}
