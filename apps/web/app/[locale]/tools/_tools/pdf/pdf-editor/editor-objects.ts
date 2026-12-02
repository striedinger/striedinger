import type { StandardFontFamily } from "../documents-shared/pdf-css-fonts";
import type { PdfImageAsset } from "../documents-shared/read-image-for-pdf";
import type { ViewRect } from "../pdf-redact/redaction-geometry";

/** A point on the page as displayed, from its top left, in points. */
export type PagePoint = readonly [number, number];

const markupKinds = ["highlight", "underline", "strikeout"] as const;
const shapeKinds = ["rectangle", "ellipse", "line", "arrow"] as const;

export type MarkupKind = (typeof markupKinds)[number];
export type ShapeKind = (typeof shapeKinds)[number];

interface PlacedObject {
  id: string;
  pageIndex: number;
  /** Where the object sits on the page as displayed, in points. */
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
  /** Points relative to the rectangle, from 0 to 1 on each axis, so the drawing scales with it. */
  points: PagePoint[];
}

interface ShapeObject extends PlacedObject {
  color: string;
  /** For lines and arrows: which corners they run between, relative to the rectangle. */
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

/** The line height of text boxes, as a multiple of the font size. */
export const textLineHeight = 1.2;
/** The distance from the top of a text line to its baseline, as a multiple of the font size. */
export const textBaseline = 0.9;
export const noteSize = 22;
