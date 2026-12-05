import type { EncodedBarcode } from "./barcode-encoders";

export interface BarcodeStyle {
  background: string;
  barHeight: number;
  foreground: string;
  /** Quiet zone on each side, in modules. */
  margin: number;
  moduleWidth: number;
  showText: boolean;
}

function escapeText(value: string) {
  return value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function isGuardModule(barcode: EncodedBarcode, moduleIndex: number) {
  return barcode.guards.some(function containsModule([start, end]) {
    return moduleIndex >= start && moduleIndex < end;
  });
}

/** Renders an encoded barcode as an SVG document in pixels, with its human-readable text. */
export function renderBarcodeSvg(barcode: EncodedBarcode, style: BarcodeStyle) {
  const { moduleWidth, barHeight, margin } = style;
  const moduleCount = barcode.modules.length;
  const outsideLeft = Math.max(
    0,
    ...barcode.textSegments.map(function measureLeft(segment) {
      return -segment.from;
    }),
  );
  const outsideRight = Math.max(
    0,
    ...barcode.textSegments.map(function measureRight(segment) {
      return segment.to - moduleCount;
    }),
  );
  const leftModules = Math.max(margin, style.showText ? outsideLeft + 1 : 0);
  const rightModules = Math.max(margin, style.showText ? outsideRight + 1 : 0);
  const fontSize = Math.max(8, Math.round(moduleWidth * 9));
  const textGap = Math.round(fontSize * 0.25);
  const guardExtension =
    style.showText && barcode.guards.length > 0 ? Math.round(fontSize * 0.6) : 0;
  const textHeight = style.showText ? fontSize + textGap : 0;
  const verticalMargin = Math.round(moduleWidth * Math.min(margin, 10));
  const width = (leftModules + moduleCount + rightModules) * moduleWidth;
  const height = verticalMargin * 2 + barHeight + textHeight;

  let bars = "";
  let runStart = -1;
  for (let index = 0; index <= moduleCount; index += 1) {
    const isBar = barcode.modules.charAt(index) === "1";
    if (isBar && runStart === -1) runStart = index;
    if (!isBar && runStart !== -1) {
      const isGuard = isGuardModule(barcode, runStart);
      bars += `M${(leftModules + runStart) * moduleWidth} ${verticalMargin}h${(index - runStart) * moduleWidth}v${barHeight + (isGuard ? guardExtension : 0)}h${-(index - runStart) * moduleWidth}z`;
      runStart = -1;
    }
  }

  const textMarkup = style.showText
    ? barcode.textSegments
        .map(function renderSegment(segment) {
          const center = (leftModules + (segment.from + segment.to) / 2) * moduleWidth;
          return `<text x="${center}" y="${verticalMargin + barHeight + textGap + fontSize * 0.8}" text-anchor="middle">${escapeText(segment.text)}</text>`;
        })
        .join("")
    : "";

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="${width}" height="${height}" fill="${style.background}"/><path fill="${style.foreground}" shape-rendering="crispEdges" d="${bars}"/><g fill="${style.foreground}" font-family="ui-monospace,SFMono-Regular,Menlo,Consolas,monospace" font-size="${fontSize}" letter-spacing="${moduleWidth}">${textMarkup}</g></svg>`;
  return { svg, width, height };
}
