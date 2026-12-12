import type { StandardFontFamily } from "../documents-shared/pdf-css-fonts";
import type { PdfImageAsset } from "../documents-shared/read-image-for-pdf";
import type { ViewRect } from "../pdf-redact/redaction-geometry";

export type PagePoint = readonly [number, number];

const markupKinds = ["highlight", "underline", "strikeout"] as const;
const shapeKinds = ["rectangle", "ellipse", "line", "arrow"] as const;

export type MarkupKind = (typeof markupKinds)[number];
export type ShapeKind = (typeof shapeKinds)[number];

interface PlacedObject {
  readonly id: string;
  readonly pageIndex: number;
  readonly rect: ViewRect;
}

export interface TextObject extends PlacedObject {
  readonly bold: boolean;
  readonly color: string;
  readonly family: StandardFontFamily;
  readonly italic: boolean;
  readonly kind: "text";
  readonly size: number;
  readonly text: string;
}

interface ImageObject extends PlacedObject {
  readonly asset: PdfImageAsset;
  readonly kind: "image";
}

interface MarkupObject extends PlacedObject {
  readonly color: string;
  readonly kind: MarkupKind;
}

interface InkObject extends PlacedObject {
  readonly color: string;
  readonly kind: "ink";
  readonly lineWidth: number;
  readonly points: readonly PagePoint[];
}

interface ShapeObject extends PlacedObject {
  readonly color: string;
  readonly from: PagePoint;
  readonly kind: ShapeKind;
  readonly lineWidth: number;
  readonly to: PagePoint;
}

interface NoteObject extends PlacedObject {
  readonly color: string;
  readonly kind: "note";
  readonly text: string;
}

interface WhiteoutObject extends PlacedObject {
  readonly kind: "whiteout";
}

export type EditorObject =
  | ImageObject
  | InkObject
  | MarkupObject
  | NoteObject
  | ShapeObject
  | TextObject
  | WhiteoutObject;

export const textLineHeight = 1.2;
export const textBaseline = 0.9;
export const noteSize = 22;
