import type { StandardFontFamily } from "../documents-shared/pdf-css-fonts";
import type { PdfImageAsset } from "../documents-shared/read-image-for-pdf";
import type { ViewRect } from "../pdf-redact/redaction-geometry";

export type PagePoint = readonly [number, number];

const markupKinds = ["highlight", "underline", "strikeout"] as const;
const shapeKinds = ["rectangle", "ellipse", "line", "arrow"] as const;

export type MarkupKind = (typeof markupKinds)[number];
export type ShapeKind = (typeof shapeKinds)[number];

interface PlacedObject {
  id: string;
  pageIndex: number;
  rect: ViewRect;
}

export interface TextObject extends PlacedObject {
  bold: boolean;
  color: string;
  family: StandardFontFamily;
  italic: boolean;
  kind: "text";
  size: number;
  text: string;
}

interface ImageObject extends PlacedObject {
  asset: PdfImageAsset;
  kind: "image";
}

interface MarkupObject extends PlacedObject {
  color: string;
  kind: MarkupKind;
}

interface InkObject extends PlacedObject {
  color: string;
  kind: "ink";
  lineWidth: number;
  points: PagePoint[];
}

interface ShapeObject extends PlacedObject {
  color: string;
  from: PagePoint;
  kind: ShapeKind;
  lineWidth: number;
  to: PagePoint;
}

interface NoteObject extends PlacedObject {
  color: string;
  kind: "note";
  text: string;
}

interface WhiteoutObject extends PlacedObject {
  kind: "whiteout";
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
