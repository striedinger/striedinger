import type { DisplaySize } from "../documents-shared/use-pdf-page-sizes";

export const stampPositions = [
  "top-left",
  "top-center",
  "top-right",
  "bottom-left",
  "bottom-center",
  "bottom-right",
] as const;

export type StampPosition = (typeof stampPositions)[number];

export type WatermarkPosition = "center" | StampPosition;

export const pageNumberFormats = [
  "plain",
  "page-of-total",
  "dashes",
  "roman-lower",
  "roman-upper",
] as const;

export type PageNumberFormat = (typeof pageNumberFormats)[number];

type TextAlign = "start" | "middle" | "end";

/** One piece of a stamp in display space (origin bottom left, y up, points). */
export type Stamp =
  | {
      align: TextAlign;
      kind: "text";
      opacity: number;
      /** Counterclockwise degrees around the anchor. */
      rotate: number;
      size: number;
      text: string;
      x: number;
      y: number;
    }
  | {
      centerX: number;
      centerY: number;
      height: number;
      kind: "image";
      opacity: number;
      rotate: number;
      width: number;
    };

export interface StampSettings {
  bates: { digits: number; position: StampPosition; prefix: string; start: number; suffix: string };
  date: { position: StampPosition; text: string };
  fontSize: number;
  headerFooter: Readonly<Record<StampPosition, string>>;
  /** Distance from the page edges, in points. */
  margin: number;
  mode: "watermark" | "numbers" | "header-footer" | "date" | "bates";
  numbers: {
    format: PageNumberFormat;
    position: StampPosition;
    skipFirst: boolean;
    start: number;
  };
  watermark: {
    /** Width over height of the watermark image, when one is used. */
    imageAspect: number | undefined;
    /** The image's width as a share of the page width. */
    imageScale: number;
    kind: "text" | "image";
    opacity: number;
    position: WatermarkPosition;
    rotation: number;
    text: string;
    tiled: boolean;
  };
}

/** Values the header and footer tokens stand for, and translated number templates. */
export interface StampContext {
  date: string;
  fileName: string;
  /** "Page {page} of {pages}" in the person's language. */
  pageOfTotalTemplate: string;
  title: string;
}

const romanNumerals = [
  [1000, "m"],
  [900, "cm"],
  [500, "d"],
  [400, "cd"],
  [100, "c"],
  [90, "xc"],
  [50, "l"],
  [40, "xl"],
  [10, "x"],
  [9, "ix"],
  [5, "v"],
  [4, "iv"],
  [1, "i"],
] as const;

/** Lowercase Roman numerals; numbers below 1 fall back to digits. */
export function toRoman(value: number) {
  if (value < 1 || !Number.isInteger(value)) return String(value);
  let remaining = value;
  let numeral = "";
  for (const [amount, letters] of romanNumerals) {
    while (remaining >= amount) {
      numeral += letters;
      remaining -= amount;
    }
  }
  return numeral;
}

export function formatPageNumber(
  format: PageNumberFormat,
  page: number,
  total: number,
  pageOfTotalTemplate: string,
) {
  switch (format) {
    case "plain":
      return String(page);
    case "page-of-total":
      return fillTokens(pageOfTotalTemplate, { page: String(page), pages: String(total) });
    case "dashes":
      return `- ${page} -`;
    case "roman-lower":
      return toRoman(page);
    case "roman-upper":
      return toRoman(page).toUpperCase();
  }
}

/** A Bates number: prefix, the number padded with zeros to `digits`, and suffix. */
export function formatBatesNumber(prefix: string, value: number, digits: number, suffix: string) {
  return `${prefix}${String(value).padStart(Math.max(1, Math.min(digits, 12)), "0")}${suffix}`;
}

/** Replaces `{name}` tokens with values; unknown tokens stay as typed. */
export function fillTokens(template: string, values: Readonly<Record<string, string>>) {
  return template.replaceAll(/\{(\w+)\}/g, function replaceToken(match, name: string) {
    return values[name] ?? match;
  });
}

/** The anchor and alignment of a line of text at one of the six edge positions. */
export function getEdgeAnchor(
  position: StampPosition,
  size: DisplaySize,
  margin: number,
  fontSize: number,
) {
  const [vertical, horizontal] = position.split("-") as ["top" | "bottom", string];
  const y = vertical === "top" ? size.height - margin - fontSize * 0.8 : margin + fontSize * 0.2;
  if (horizontal === "left") return { align: "start" as const, x: margin, y };
  if (horizontal === "right") return { align: "end" as const, x: size.width - margin, y };
  return { align: "middle" as const, x: size.width / 2, y };
}

function edgeText(
  text: string,
  position: StampPosition,
  size: DisplaySize,
  settings: StampSettings,
): Stamp[] {
  if (!text) return [];
  const anchor = getEdgeAnchor(position, size, settings.margin, settings.fontSize);
  return [{ ...anchor, kind: "text", opacity: 1, rotate: 0, size: settings.fontSize, text }];
}

function getWatermarkCenter(
  position: WatermarkPosition,
  size: DisplaySize,
  margin: number,
  extent: number,
) {
  if (position === "center") return { x: size.width / 2, y: size.height / 2 };
  const [vertical, horizontal] = position.split("-") as ["top" | "bottom", string];
  const half = extent / 2;
  return {
    x:
      horizontal === "left"
        ? margin + half
        : horizontal === "right"
          ? size.width - margin - half
          : size.width / 2,
    y: vertical === "top" ? size.height - margin - half : margin + half,
  };
}

/** Center points of a tiled watermark, offset every other row like brickwork. */
function getTileCenters(size: DisplaySize, stepX: number, stepY: number) {
  const centers: { x: number; y: number }[] = [];
  const safeStepX = Math.max(stepX, 24);
  const safeStepY = Math.max(stepY, 24);
  let row = 0;
  for (let y = safeStepY / 2; y < size.height + safeStepY / 2; y += safeStepY) {
    const offset = row % 2 === 0 ? 0 : safeStepX / 2;
    for (let x = offset; x < size.width + safeStepX / 2; x += safeStepX) centers.push({ x, y });
    row += 1;
  }
  return centers.slice(0, 400);
}

function watermarkStamps(size: DisplaySize, settings: StampSettings): Stamp[] {
  const { watermark } = settings;
  const radians = (watermark.rotation * Math.PI) / 180;
  if (watermark.kind === "image") {
    if (watermark.imageAspect === undefined || watermark.imageAspect <= 0) return [];
    const width = size.width * watermark.imageScale;
    const height = width / watermark.imageAspect;
    const extent = Math.max(width, height);
    const centers = watermark.tiled
      ? getTileCenters(size, width * 1.6, height * 1.8)
      : [getWatermarkCenter(watermark.position, size, settings.margin, extent)];
    return centers.map(function placeImage(center): Stamp {
      return {
        centerX: center.x,
        centerY: center.y,
        height,
        kind: "image",
        opacity: watermark.opacity,
        rotate: watermark.rotation,
        width,
      };
    });
  }
  if (!watermark.text.trim()) return [];
  const approximateWidth = watermark.text.length * settings.fontSize * 0.55;
  const centers = watermark.tiled
    ? getTileCenters(size, approximateWidth * 1.3 + settings.fontSize, settings.fontSize * 4)
    : [getWatermarkCenter(watermark.position, size, settings.margin, settings.fontSize)];
  const baselineShift = settings.fontSize * 0.35;
  return centers.map(function placeText(center): Stamp {
    return {
      align: "middle",
      kind: "text",
      opacity: watermark.opacity,
      rotate: watermark.rotation,
      size: settings.fontSize,
      text: watermark.text,
      x: center.x + Math.sin(radians) * baselineShift,
      y: center.y - Math.cos(radians) * baselineShift,
    };
  });
}

/**
 * What to draw on one page. `ordinal` counts the stamped pages from 0, which numbering and
 * Bates follow; `stampedCount` is how many pages get stamped.
 */
export function layoutStamps(
  settings: StampSettings,
  page: { index: number; ordinal: number; size: DisplaySize },
  counts: { pageCount: number; stampedCount: number },
  context: StampContext,
): Stamp[] {
  switch (settings.mode) {
    case "watermark":
      return watermarkStamps(page.size, settings);
    case "numbers": {
      const { numbers } = settings;
      if (numbers.skipFirst && page.ordinal === 0) return [];
      const ordinal = numbers.skipFirst ? page.ordinal - 1 : page.ordinal;
      const stamped = numbers.skipFirst ? counts.stampedCount - 1 : counts.stampedCount;
      const text = formatPageNumber(
        numbers.format,
        numbers.start + ordinal,
        numbers.start + stamped - 1,
        context.pageOfTotalTemplate,
      );
      return edgeText(text, numbers.position, page.size, settings);
    }
    case "header-footer": {
      const values = {
        date: context.date,
        filename: context.fileName,
        page: String(page.index + 1),
        pages: String(counts.pageCount),
        title: context.title,
      };
      return stampPositions.flatMap(function placeSlot(position) {
        return edgeText(
          fillTokens(settings.headerFooter[position], values),
          position,
          page.size,
          settings,
        );
      });
    }
    case "date":
      return edgeText(settings.date.text, settings.date.position, page.size, settings);
    case "bates": {
      const { bates } = settings;
      const text = formatBatesNumber(
        bates.prefix,
        bates.start + page.ordinal,
        bates.digits,
        bates.suffix,
      );
      return edgeText(text, bates.position, page.size, settings);
    }
  }
}
