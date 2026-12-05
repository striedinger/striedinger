/** Text set in one style. Sizes are in points. */
interface PptxRun {
  bold: boolean;
  color: string | undefined;
  font: string | undefined;
  italic: boolean;
  size: number | undefined;
  text: string;
  underline: boolean;
}

export interface PptxParagraph {
  align: "left" | "center" | "right" | "justify";
  /** The bullet character or number shown before the paragraph, if any. */
  bullet: string | undefined;
  /** Indent level, from 0. */
  level: number;
  runs: PptxRun[];
}

interface PptxBox {
  height: number;
  rotation: number;
  width: number;
  x: number;
  y: number;
}

export type PptxElement =
  | (PptxBox & {
      fill: string | undefined;
      geometry: "rect" | "ellipse" | "roundRect" | "other";
      kind: "shape";
      line: { color: string; width: number } | undefined;
      paragraphs: PptxParagraph[];
      verticalAlign: "top" | "middle" | "bottom";
    })
  | (PptxBox & { kind: "picture"; source: string })
  | (PptxBox & {
      columnWidths: number[];
      kind: "table";
      rows: { cells: { fill: string | undefined; paragraphs: PptxParagraph[] }[] }[];
    });

interface PptxSlide {
  background: string | undefined;
  elements: PptxElement[];
}

export interface PptxPresentation {
  height: number;
  slides: PptxSlide[];
  width: number;
}

/** The files of an unzipped PPTX, keyed by path such as `ppt/slides/slide1.xml`. */
export type PptxFiles = Readonly<Record<string, Uint8Array>>;

const emuPerPoint = 12_700;
const maximumSlides = 500;
const relationshipNamespace = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";

const imageTypes: Readonly<Record<string, string>> = {
  bmp: "image/bmp",
  gif: "image/gif",
  jpeg: "image/jpeg",
  jpg: "image/jpeg",
  png: "image/png",
  svg: "image/svg+xml",
  webp: "image/webp",
};

const schemeAliases: Readonly<Record<string, string>> = {
  bg1: "lt1",
  bg2: "lt2",
  tx1: "dk1",
  tx2: "dk2",
};

interface Part {
  document: Document;
  path: string;
  relationships: Map<string, { target: string; type: string }>;
}

interface ParseContext {
  files: PptxFiles;
  layout: Part | undefined;
  master: Part | undefined;
  slide: Part;
  theme: Map<string, string>;
}

const decoder = new TextDecoder();

function readFile(files: PptxFiles, path: string) {
  return Object.hasOwn(files, path) ? files[path] : undefined;
}

/**
 * Parses one XML part. Office parts never declare a DTD, so parts that do are skipped rather
 * than handing the parser entity definitions that could expand without bound.
 */
function readXml(files: PptxFiles, path: string) {
  const bytes = readFile(files, path);
  if (!bytes) return undefined;
  const text = decoder.decode(bytes);
  if (/<!DOCTYPE/i.test(text)) return undefined;
  const document = new DOMParser().parseFromString(text, "application/xml");
  return document.getElementsByTagName("parsererror").length > 0 ? undefined : document;
}

/** Direct children with a qualified tag name such as `a:off`. */
function childElements(element: Element | undefined, name: string) {
  if (!element) return [];
  return [...element.children].filter(function matchesName(candidate) {
    return candidate.tagName === name;
  });
}

function child(element: Element | undefined, name: string) {
  return childElements(element, name)[0];
}

function descendant(element: Element | Document | undefined, name: string) {
  return element?.getElementsByTagName(name)[0];
}

function numberAttribute(element: Element | undefined, name: string) {
  const value = element?.getAttribute(name);
  if (value === null || value === undefined || value === "") return undefined;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
}

function resolvePath(fromPath: string, target: string) {
  if (target.startsWith("/")) return target.slice(1);
  const parts = fromPath.split("/").slice(0, -1);
  for (const segment of target.split("/")) {
    if (segment === "..") parts.pop();
    else if (segment !== ".") parts.push(segment);
  }
  return parts.join("/");
}

function readPart(files: PptxFiles, path: string): Part | undefined {
  const document = readXml(files, path);
  if (!document) return undefined;
  const slash = path.lastIndexOf("/");
  const relationshipsPath = `${path.slice(0, slash)}/_rels/${path.slice(slash + 1)}.rels`;
  const relationships = new Map<string, { target: string; type: string }>();
  const relationshipsDocument = readXml(files, relationshipsPath);
  for (const relationship of relationshipsDocument?.getElementsByTagName("Relationship") ?? []) {
    const id = relationship.getAttribute("Id");
    const target = relationship.getAttribute("Target");
    if (!id || !target || relationship.getAttribute("TargetMode") === "External") continue;
    relationships.set(id, {
      target: resolvePath(path, target),
      type: relationship.getAttribute("Type") ?? "",
    });
  }
  return { document, path, relationships };
}

function findRelated(part: Part | undefined, typeSuffix: string) {
  if (!part) return undefined;
  for (const relationship of part.relationships.values()) {
    if (relationship.type.endsWith(typeSuffix)) return relationship.target;
  }
  return undefined;
}

function toHex(value: number) {
  return Math.round(Math.min(Math.max(value, 0), 255))
    .toString(16)
    .padStart(2, "0");
}

/** Applies DrawingML luminance modifiers (`lumMod`, `lumOff`) to a hex color. */
export function adjustLuminance(hex: string, lumMod: number, lumOff: number) {
  const value = Number.parseInt(hex.slice(1), 16);
  const red = ((value >> 16) & 255) / 255;
  const green = ((value >> 8) & 255) / 255;
  const blue = (value & 255) / 255;
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  let hue = 0;
  let saturation = 0;
  let lightness = (max + min) / 2;
  if (max !== min) {
    const delta = max - min;
    saturation = lightness > 0.5 ? delta / (2 - max - min) : delta / (max + min);
    hue =
      max === red
        ? (green - blue) / delta + (green < blue ? 6 : 0)
        : max === green
          ? (blue - red) / delta + 2
          : (red - green) / delta + 4;
    hue /= 6;
  }
  lightness = Math.min(Math.max(lightness * lumMod + lumOff, 0), 1);
  function channel(offset: number) {
    if (saturation === 0) return lightness * 255;
    const q =
      lightness < 0.5
        ? lightness * (1 + saturation)
        : lightness + saturation - lightness * saturation;
    const p = 2 * lightness - q;
    let t = hue + offset;
    if (t < 0) t += 1;
    if (t > 1) t -= 1;
    const result =
      t < 1 / 6
        ? p + (q - p) * 6 * t
        : t < 1 / 2
          ? q
          : t < 2 / 3
            ? p + (q - p) * (2 / 3 - t) * 6
            : p;
    return result * 255;
  }
  return `#${toHex(channel(1 / 3))}${toHex(channel(0))}${toHex(channel(-1 / 3))}`;
}

/** Reads a DrawingML color element (`a:srgbClr`, `a:schemeClr`, `a:sysClr`, `a:prstClr`). */
function readColor(element: Element | undefined, theme: ReadonlyMap<string, string>) {
  if (!element) return undefined;
  let hex: string | undefined;
  for (const colorElement of element.children) {
    const value = colorElement.getAttribute("val") ?? "";
    switch (colorElement.tagName) {
      case "a:srgbClr":
        hex = /^[\da-f]{6}$/i.test(value) ? `#${value.toLowerCase()}` : undefined;
        break;
      case "a:schemeClr":
        hex = theme.get(schemeAliases[value] ?? value);
        break;
      case "a:sysClr": {
        const last = colorElement.getAttribute("lastClr") ?? "";
        hex = /^[\da-f]{6}$/i.test(last) ? `#${last.toLowerCase()}` : undefined;
        break;
      }
      case "a:prstClr":
        hex = value === "white" ? "#ffffff" : value === "black" ? "#000000" : undefined;
        break;
      default:
        continue;
    }
    if (!hex) return undefined;
    const lumMod = numberAttribute(child(colorElement, "a:lumMod"), "val");
    const lumOff = numberAttribute(child(colorElement, "a:lumOff"), "val");
    if (lumMod !== undefined || lumOff !== undefined) {
      hex = adjustLuminance(hex, (lumMod ?? 100_000) / 100_000, (lumOff ?? 0) / 100_000);
    }
    return hex;
  }
  return undefined;
}

function readFill(properties: Element | undefined, theme: ReadonlyMap<string, string>) {
  if (!properties || child(properties, "a:noFill")) return undefined;
  const solid = child(properties, "a:solidFill");
  if (solid) return readColor(solid, theme);
  const gradient = child(properties, "a:gradFill");
  const firstStop = descendant(gradient, "a:gs");
  return firstStop ? readColor(firstStop, theme) : undefined;
}

/** Reads the color scheme of the first theme, such as `accent1` → `#4472c4`. */
function readTheme(document: Document | undefined) {
  const theme = new Map<string, string>();
  const scheme = descendant(document, "a:clrScheme");
  for (const entry of scheme?.children ?? []) {
    const color = readColor(entry, theme);
    if (color) theme.set(entry.tagName.replace(/^a:/, ""), color);
  }
  return theme;
}

function readTransform(element: Element | undefined) {
  const transform = descendant(element, "a:xfrm");
  const offset = child(transform, "a:off");
  const extent = child(transform, "a:ext");
  if (!transform || !offset || !extent) return undefined;
  return {
    childHeight: numberAttribute(child(transform, "a:chExt"), "cy"),
    childWidth: numberAttribute(child(transform, "a:chExt"), "cx"),
    childX: numberAttribute(child(transform, "a:chOff"), "x"),
    childY: numberAttribute(child(transform, "a:chOff"), "y"),
    height: numberAttribute(extent, "cy") ?? 0,
    rotation: (numberAttribute(transform, "rot") ?? 0) / 60_000,
    width: numberAttribute(extent, "cx") ?? 0,
    x: numberAttribute(offset, "x") ?? 0,
    y: numberAttribute(offset, "y") ?? 0,
  };
}

type Transform = NonNullable<ReturnType<typeof readTransform>>;

/** Maps a group's child coordinates (EMU) into slide coordinates (EMU). */
interface GroupMapping {
  offsetX: number;
  offsetY: number;
  scaleX: number;
  scaleY: number;
}

const identityMapping: GroupMapping = { offsetX: 0, offsetY: 0, scaleX: 1, scaleY: 1 };

function toBox(transform: Transform, mapping: GroupMapping): PptxBox {
  return {
    height: (transform.height * mapping.scaleY) / emuPerPoint,
    rotation: transform.rotation,
    width: (transform.width * mapping.scaleX) / emuPerPoint,
    x: (mapping.offsetX + transform.x * mapping.scaleX) / emuPerPoint,
    y: (mapping.offsetY + transform.y * mapping.scaleY) / emuPerPoint,
  };
}

function getPlaceholder(shape: Element) {
  const placeholder = descendant(child(shape, "p:nvSpPr") ?? shape, "p:ph");
  if (!placeholder) return undefined;
  return {
    index: placeholder.getAttribute("idx") ?? undefined,
    type: placeholder.getAttribute("type") ?? "body",
  };
}

function findPlaceholderShape(
  part: Part | undefined,
  placeholder: { index?: string | undefined; type: string },
) {
  if (!part) return undefined;
  const shapes = [...part.document.getElementsByTagName("p:sp")];
  const byIndex = placeholder.index
    ? shapes.find(function matchesIndex(shape) {
        return getPlaceholder(shape)?.index === placeholder.index;
      })
    : undefined;
  return (
    byIndex ??
    shapes.find(function matchesType(shape) {
      return getPlaceholder(shape)?.type === placeholder.type;
    })
  );
}

function getTextStyleLevel(
  context: ParseContext,
  placeholderType: string | undefined,
  level: number,
) {
  const styles = descendant(context.master?.document, "p:txStyles");
  const styleName =
    placeholderType === "title" || placeholderType === "ctrTitle"
      ? "p:titleStyle"
      : placeholderType === undefined
        ? "p:otherStyle"
        : "p:bodyStyle";
  return child(child(styles, styleName), `a:lvl${level + 1}pPr`);
}

function readParagraphs(
  body: Element | undefined,
  context: ParseContext,
  placeholderType: string | undefined,
): PptxParagraph[] {
  const numbering = new Map<number, number>();
  return childElements(body, "a:p").map(function readParagraph(paragraph): PptxParagraph {
    const properties = child(paragraph, "a:pPr");
    const level = numberAttribute(properties, "lvl") ?? 0;
    const inherited = getTextStyleLevel(context, placeholderType, level);
    const alignment = properties?.getAttribute("algn") ?? inherited?.getAttribute("algn") ?? "l";
    const defaultRun = child(inherited, "a:defRPr");
    const runs = [...paragraph.children]
      .filter(function isRun(element) {
        return (
          element.tagName === "a:r" || element.tagName === "a:fld" || element.tagName === "a:br"
        );
      })
      .map(function readRun(run): PptxRun {
        const runProperties = child(run, "a:rPr");
        const size = numberAttribute(runProperties, "sz") ?? numberAttribute(defaultRun, "sz");
        const latin = child(runProperties, "a:latin")?.getAttribute("typeface") ?? undefined;
        return {
          bold: (runProperties?.getAttribute("b") ?? defaultRun?.getAttribute("b")) === "1",
          color: readFill(runProperties, context.theme) ?? readFill(defaultRun, context.theme),
          font: latin && !latin.startsWith("+") ? latin : undefined,
          italic: (runProperties?.getAttribute("i") ?? defaultRun?.getAttribute("i")) === "1",
          size: size === undefined ? undefined : size / 100,
          text: run.tagName === "a:br" ? "\n" : (child(run, "a:t")?.textContent ?? ""),
          underline: (runProperties?.getAttribute("u") ?? "none") !== "none",
        };
      });
    const hasText = runs.some(function hasVisibleText(run) {
      return run.text.trim().length > 0;
    });
    let bullet: string | undefined;
    const bulletSource =
      properties &&
      (child(properties, "a:buChar") ||
        child(properties, "a:buAutoNum") ||
        child(properties, "a:buNone"))
        ? properties
        : placeholderType === undefined ||
            placeholderType === "title" ||
            placeholderType === "ctrTitle"
          ? undefined
          : inherited;
    if (hasText && bulletSource && !child(bulletSource, "a:buNone")) {
      const character = child(bulletSource, "a:buChar")?.getAttribute("char");
      if (child(bulletSource, "a:buAutoNum")) {
        const next = (numbering.get(level) ?? 0) + 1;
        numbering.set(level, next);
        bullet = `${next}.`;
      } else if (character) {
        bullet = character;
      }
    }
    return {
      align:
        alignment === "ctr"
          ? "center"
          : alignment === "r"
            ? "right"
            : alignment === "just"
              ? "justify"
              : "left",
      bullet,
      level,
      runs,
    };
  });
}

function readShape(
  shape: Element,
  context: ParseContext,
  mapping: GroupMapping,
): PptxElement | undefined {
  const placeholder = getPlaceholder(shape);
  const properties = child(shape, "p:spPr");
  let transform = readTransform(properties);
  if (!transform && placeholder) {
    transform =
      readTransform(child(findPlaceholderShape(context.layout, placeholder), "p:spPr")) ??
      readTransform(child(findPlaceholderShape(context.master, placeholder), "p:spPr"));
  }
  if (!transform) return undefined;
  const geometry = child(properties, "a:prstGeom")?.getAttribute("prst") ?? "rect";
  const line = child(properties, "a:ln");
  const lineColor = line ? readFill(line, context.theme) : undefined;
  const body = child(shape, "p:txBody");
  const anchor = child(body, "a:bodyPr")?.getAttribute("anchor");
  const styleFill = readColor(descendant(child(shape, "p:style"), "a:fillRef"), context.theme);
  return {
    ...toBox(transform, mapping),
    fill: child(properties, "a:noFill")
      ? undefined
      : (readFill(properties, context.theme) ?? styleFill),
    geometry:
      geometry === "rect" || geometry === "ellipse" || geometry === "roundRect"
        ? geometry
        : "other",
    kind: "shape",
    line: lineColor
      ? { color: lineColor, width: (numberAttribute(line, "w") ?? 12_700) / emuPerPoint }
      : undefined,
    paragraphs: readParagraphs(body, context, placeholder?.type),
    verticalAlign: anchor === "ctr" ? "middle" : anchor === "b" ? "bottom" : "top",
  };
}

function readPicture(
  picture: Element,
  context: ParseContext,
  mapping: GroupMapping,
): PptxElement | undefined {
  const transform = readTransform(child(picture, "p:spPr"));
  const blip = descendant(child(picture, "p:blipFill"), "a:blip");
  const id = blip?.getAttributeNS(relationshipNamespace, "embed") ?? blip?.getAttribute("r:embed");
  const target = id ? context.slide.relationships.get(id)?.target : undefined;
  const bytes = target ? readFile(context.files, target) : undefined;
  const extension = target?.split(".").pop()?.toLowerCase() ?? "";
  const type = Object.hasOwn(imageTypes, extension) ? imageTypes[extension] : undefined;
  if (!transform || !bytes || !type) return undefined;
  return { ...toBox(transform, mapping), kind: "picture", source: toDataUrl(bytes, type) };
}

function readTable(
  frame: Element,
  context: ParseContext,
  mapping: GroupMapping,
): PptxElement | undefined {
  const transform = readTransform(child(frame, "p:xfrm") ? frame : undefined);
  const table = descendant(frame, "a:tbl");
  if (!transform || !table) return undefined;
  return {
    ...toBox(transform, mapping),
    columnWidths: childElements(child(table, "a:tblGrid"), "a:gridCol").map(
      function readWidth(column) {
        return ((numberAttribute(column, "w") ?? 0) * mapping.scaleX) / emuPerPoint;
      },
    ),
    kind: "table",
    rows: childElements(table, "a:tr").map(function readRow(row) {
      return {
        cells: childElements(row, "a:tc").map(function readCell(cell) {
          return {
            fill: readFill(child(cell, "a:tcPr"), context.theme),
            paragraphs: readParagraphs(child(cell, "a:txBody"), context, undefined),
          };
        }),
      };
    }),
  };
}

function readElements(
  container: Element,
  context: ParseContext,
  mapping: GroupMapping,
): PptxElement[] {
  const elements: PptxElement[] = [];
  for (const element of container.children) {
    switch (element.tagName) {
      case "p:sp": {
        const shape = readShape(element, context, mapping);
        if (shape) elements.push(shape);
        break;
      }
      case "p:pic": {
        const picture = readPicture(element, context, mapping);
        if (picture) elements.push(picture);
        break;
      }
      case "p:graphicFrame": {
        const table = readTable(element, context, mapping);
        if (table) elements.push(table);
        break;
      }
      case "p:grpSp": {
        const transform = readTransform(child(element, "p:grpSpPr"));
        if (!transform) break;
        const scaleX =
          transform.childWidth === undefined || transform.childWidth === 0
            ? 1
            : transform.width / transform.childWidth;
        const scaleY =
          transform.childHeight === undefined || transform.childHeight === 0
            ? 1
            : transform.height / transform.childHeight;
        const groupMapping: GroupMapping = {
          offsetX:
            mapping.offsetX + (transform.x - (transform.childX ?? 0) * scaleX) * mapping.scaleX,
          offsetY:
            mapping.offsetY + (transform.y - (transform.childY ?? 0) * scaleY) * mapping.scaleY,
          scaleX: mapping.scaleX * scaleX,
          scaleY: mapping.scaleY * scaleY,
        };
        elements.push(...readElements(element, context, groupMapping));
        break;
      }
      default:
        break;
    }
  }
  return elements;
}

function readBackground(part: Part | undefined, theme: ReadonlyMap<string, string>) {
  const background = descendant(part?.document, "p:bg");
  if (!background) return undefined;
  return (
    readFill(child(background, "p:bgPr"), theme) ?? readColor(child(background, "p:bgRef"), theme)
  );
}

function toDataUrl(bytes: Uint8Array, type: string) {
  let binary = "";
  for (let index = 0; index < bytes.length; index += 0x80_00) {
    binary += String.fromCodePoint(...bytes.subarray(index, index + 0x80_00));
  }
  return `data:${type};base64,${btoa(binary)}`;
}

/**
 * Reads the slides of an unzipped PPTX: text boxes with their fonts, sizes, colors, alignment
 * and bullets, pictures, simple shape fills and outlines, tables, and backgrounds. Positions
 * come from the slide or, for placeholders, its layout and master. Effects, charts, SmartArt,
 * and animations are not read.
 */
export function parsePptx(files: PptxFiles): PptxPresentation {
  const presentation = readPart(files, "ppt/presentation.xml");
  if (!presentation) throw new Error("This is not a PowerPoint presentation.");
  const size = descendant(presentation.document, "p:sldSz");
  const width = (numberAttribute(size, "cx") ?? 9_144_000) / emuPerPoint;
  const height = (numberAttribute(size, "cy") ?? 6_858_000) / emuPerPoint;
  const themePath = findRelated(presentation, "/theme");
  const theme = readTheme(themePath ? readXml(files, themePath) : undefined);
  const slideIds = [...presentation.document.getElementsByTagName("p:sldId")];
  const slides: PptxSlide[] = [];
  for (const slideId of slideIds.slice(0, maximumSlides)) {
    const id = slideId.getAttributeNS(relationshipNamespace, "id") ?? slideId.getAttribute("r:id");
    const path = id ? presentation.relationships.get(id)?.target : undefined;
    const slide = path ? readPart(files, path) : undefined;
    if (!slide) continue;
    const layoutPath = findRelated(slide, "/slideLayout");
    const layout = layoutPath ? readPart(files, layoutPath) : undefined;
    const masterPath = findRelated(layout, "/slideMaster");
    const master = masterPath ? readPart(files, masterPath) : undefined;
    const context: ParseContext = { files, layout, master, slide, theme };
    const tree = descendant(slide.document, "p:spTree");
    slides.push({
      background:
        readBackground(slide, theme) ??
        readBackground(layout, theme) ??
        readBackground(master, theme),
      elements: tree ? readElements(tree, context, identityMapping) : [],
    });
  }
  return { height, slides, width };
}
