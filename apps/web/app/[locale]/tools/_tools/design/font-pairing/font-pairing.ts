import { hasText } from "../../../../../../lib/values";
import { getFontStack, type FontStackId } from "../shared/font-stacks";

export const fontPairings = [
  { id: "editorial", heading: "didone", body: "transitional", headingWeight: 700 },
  { id: "product", heading: "geometric", body: "humanist", headingWeight: 700 },
  { id: "bookish", heading: "old-style", body: "old-style", headingWeight: 600 },
  { id: "contemporary", heading: "neo-grotesque", body: "transitional", headingWeight: 800 },
  { id: "technical", heading: "monospace", body: "neo-grotesque", headingWeight: 600 },
  { id: "friendly", heading: "rounded", body: "humanist", headingWeight: 700 },
  { id: "industrial", heading: "industrial", body: "system", headingWeight: 700 },
  { id: "newspaper", heading: "slab", body: "transitional", headingWeight: 700 },
  { id: "elegant", heading: "classical-humanist", body: "old-style", headingWeight: 500 },
  { id: "playful", heading: "handwritten", body: "rounded", headingWeight: 400 },
] as const satisfies readonly {
  readonly body: FontStackId;
  readonly heading: FontStackId;
  readonly headingWeight: number;
  readonly id: string;
}[];

export type FontPairingId = (typeof fontPairings)[number]["id"];

export const commonFontFamilies = [
  "American Typewriter",
  "Arial",
  "Avenir Next",
  "Baskerville",
  "Book Antiqua",
  "Calibri",
  "Cambria",
  "Candara",
  "Cantarell",
  "Century Gothic",
  "Charter",
  "Consolas",
  "Constantia",
  "Corbel",
  "Courier New",
  "DejaVu Sans",
  "DejaVu Serif",
  "Didot",
  "Fira Sans",
  "Franklin Gothic Medium",
  "Futura",
  "Garamond",
  "Georgia",
  "Gill Sans",
  "Helvetica Neue",
  "Hoefler Text",
  "Inter",
  "Iowan Old Style",
  "Liberation Sans",
  "Liberation Serif",
  "Lucida Grande",
  "Menlo",
  "Monaco",
  "New York",
  "Noto Sans",
  "Noto Serif",
  "Optima",
  "Palatino",
  "Roboto",
  "Rockwell",
  "Segoe UI",
  "Seravek",
  "Source Sans Pro",
  "Tahoma",
  "Times New Roman",
  "Trebuchet MS",
  "Ubuntu",
  "Verdana",
] as const;

function quoteFamily(family: string) {
  return `"${family.replaceAll("\\", "\\\\").replaceAll('"', '\\"')}"`;
}

export type FontChoice =
  | { readonly kind: "stack"; readonly id: FontStackId }
  | { readonly family: string; readonly kind: "local" }
  | {
      readonly family: string;
      readonly fileName: string;
      readonly kind: "upload";
      readonly name: string;
    };

export function getFontFamily(choice: FontChoice) {
  switch (choice.kind) {
    case "stack":
      return getFontStack(choice.id);
    case "local":
      return `${quoteFamily(choice.family)}, system-ui, sans-serif`;
    case "upload":
      return `${quoteFamily(choice.name)}, system-ui, sans-serif`;
    default:
      throw new RangeError("Unexpected kind");
  }
}

export interface TextStyle {
  readonly lineHeight: number;
  readonly size: number;
  readonly weight: number;
}

function formatFontFace(choice: FontChoice) {
  if (choice.kind !== "upload") return "";
  const extension = choice.fileName.split(".").pop()?.toLowerCase() ?? "";
  const formats: Record<string, string> = {
    ttf: "truetype",
    otf: "opentype",
    woff: "woff",
    woff2: "woff2",
  };
  const format = formats[extension];
  return `@font-face {\n  font-family: ${quoteFamily(choice.name)};\n  src: url(${JSON.stringify(choice.fileName)})${hasText(format) ? ` format("${format}")` : ""};\n  font-display: swap;\n}\n\n`;
}

export function formatPairingCss(
  heading: FontChoice,
  headingStyle: TextStyle,
  body: FontChoice,
  bodyStyle: TextStyle,
) {
  const faces = [...new Set([formatFontFace(heading), formatFontFace(body)])].join("");
  return `${faces}h1,\nh2,\nh3 {\n  font-family: ${getFontFamily(heading)};\n  font-size: ${String(headingStyle.size / 16)}rem;\n  font-weight: ${String(headingStyle.weight)};\n  line-height: ${String(headingStyle.lineHeight)};\n}\n\nbody {\n  font-family: ${getFontFamily(body)};\n  font-size: ${String(bodyStyle.size / 16)}rem;\n  font-weight: ${String(bodyStyle.weight)};\n  line-height: ${String(bodyStyle.lineHeight)};\n}`;
}

export function getFontNameFromFile(fileName: string) {
  return (
    fileName
      .replace(/\.[^.]+$/u, "")
      .replaceAll(/[-_]+/gu, " ")
      .trim() || "Font"
  );
}
