import type { CodeToken } from "./code-tokens";

import {
  backgroundPresets,
  getScopeColor,
  type BackgroundPresetId,
  type CodeTheme,
} from "./code-themes";
import { countCharacters, wrapTokenLines } from "./code-tokens";

export const codeFontFamily =
  'ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace';

const titleFontFamily = 'system-ui, -apple-system, "Segoe UI", sans-serif';

export type BackgroundMode = "gradient" | "solid" | "transparent";

export interface CodeImageOptions {
  readonly backgroundMode: BackgroundMode;
  readonly backgroundPreset: BackgroundPresetId;
  readonly chrome: "mac" | "none";
  readonly fixedWidth: number | undefined;
  readonly fontSize: number;
  readonly lineNumbers: boolean;
  readonly padding: number;
  readonly solidColor: string;
  readonly theme: CodeTheme;
  readonly title: string;
}

interface TextOperation {
  readonly align: "left" | "right" | "center";
  readonly color: string;
  readonly font: "code" | "title";
  readonly text: string;
  readonly x: number;
  readonly y: number;
}

export interface CodeImageLayout {
  readonly background: { readonly mode: BackgroundMode; readonly colors: readonly string[] };
  readonly dots: readonly { readonly x: number; readonly y: number; readonly color: string }[];
  readonly fontSize: number;
  readonly height: number;
  readonly texts: readonly TextOperation[];
  readonly width: number;
  readonly window: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
    readonly color: string;
  };
}

const innerPadding = 20;
const chromeHeight = 40;
const maximumAutoColumns = 160;
const minimumWindowWidth = 320;
const windowRadius = 12;
const dotColors = ["#ff5f57", "#febc2e", "#28c840"] as const;

export function layoutCodeImage(
  lines: readonly Readonly<CodeToken[]>[],
  options: CodeImageOptions,
  measure: (text: string) => number,
): CodeImageLayout {
  const { fontSize, padding, theme } = options;
  const lineHeight = Math.round(fontSize * 1.6);
  const characterWidth = measure("M");
  const gutterWidth = options.lineNumbers ? measure(String(lines.length)) + 20 : 0;
  const hasBar = options.chrome === "mac" || options.title.trim() !== "";
  const barHeight = hasBar ? chromeHeight : 0;
  const longest = Math.max(
    0,
    ...lines.map(function countColumns(line) {
      return line.reduce(function addLength(total, token) {
        return total + countCharacters(token.text);
      }, 0);
    }),
  );
  const columns =
    options.fixedWidth === undefined
      ? Math.min(Math.max(longest, 1), maximumAutoColumns)
      : Math.max(
          10,
          Math.floor(
            (options.fixedWidth - padding * 2 - innerPadding * 2 - gutterWidth) / characterWidth,
          ),
        );
  const rows = wrapTokenLines(lines, columns);
  const windowWidth =
    options.fixedWidth === undefined
      ? Math.max(
          minimumWindowWidth,
          Math.ceil(columns * characterWidth + gutterWidth + innerPadding * 2),
        )
      : options.fixedWidth - padding * 2;
  const windowHeight = barHeight + innerPadding * (hasBar ? 1 : 2) + rows.length * lineHeight;
  const window = {
    x: padding,
    y: padding,
    width: windowWidth,
    height: windowHeight,
    color: theme.background,
  };
  const texts: TextOperation[] = [];
  const dots =
    options.chrome === "mac"
      ? dotColors.map(function placeDot(color, index) {
          return { x: padding + 20 + index * 20, y: padding + barHeight / 2, color };
        })
      : [];
  if (options.title.trim()) {
    texts.push({
      align: "center",
      color: theme.title,
      font: "title",
      text: options.title.trim(),
      x: padding + windowWidth / 2,
      y: padding + barHeight / 2,
    });
  }
  const codeTop = padding + (hasBar ? barHeight : innerPadding);
  const codeLeft = padding + innerPadding + gutterWidth;
  for (const [rowIndex, row] of rows.entries()) {
    const y = codeTop + rowIndex * lineHeight + lineHeight / 2;
    if (options.lineNumbers && row.lineNumber !== undefined) {
      texts.push({
        align: "right",
        color: theme.lineNumber,
        font: "code",
        text: String(row.lineNumber),
        x: codeLeft - 16,
        y,
      });
    }
    let x = codeLeft;
    for (const token of row.tokens) {
      if (token.text.trim()) {
        texts.push({
          align: "left",
          color: token.scope ? getScopeColor(theme, token.scope) : theme.foreground,
          font: "code",
          text: token.text,
          x,
          y,
        });
      }
      x += measure(token.text);
    }
  }
  return {
    background: {
      mode: options.backgroundMode,
      colors:
        options.backgroundMode === "solid"
          ? [options.solidColor]
          : backgroundPresets[options.backgroundPreset],
    },
    dots,
    fontSize,
    height: Math.ceil(windowHeight + padding * 2),
    texts,
    width: Math.ceil(windowWidth + padding * 2),
    window,
  };
}

function getFont(layout: CodeImageLayout, font: TextOperation["font"]) {
  return font === "code" ? `${layout.fontSize}px ${codeFontFamily}` : `600 13px ${titleFontFamily}`;
}

export function drawCodeImage<Canvas extends HTMLCanvasElement>(
  canvas: Canvas,
  layout: CodeImageLayout,
  scale: number,
): Canvas {
  canvas.width = Math.round(layout.width * scale);
  canvas.height = Math.round(layout.height * scale);
  const context = canvas.getContext("2d");
  if (!context) return canvas;
  context.scale(scale, scale);
  context.clearRect(0, 0, layout.width, layout.height);
  const { background, window } = layout;
  if (background.mode !== "transparent") {
    if (background.colors.length > 1) {
      const gradient = context.createLinearGradient(0, 0, layout.width, layout.height);
      for (const [index, color] of background.colors.entries()) {
        gradient.addColorStop(index / (background.colors.length - 1), color);
      }
      context.fillStyle = gradient;
    } else {
      context.fillStyle = background.colors[0] ?? "#ffffff";
    }
    context.fillRect(0, 0, layout.width, layout.height);
  }
  context.save();
  context.shadowColor = "rgba(0, 0, 0, 0.35)";
  context.shadowBlur = 40;
  context.shadowOffsetY = 16;
  context.fillStyle = window.color;
  context.beginPath();
  context.roundRect(window.x, window.y, window.width, window.height, windowRadius);
  context.fill();
  context.restore();
  for (const dot of layout.dots) {
    context.fillStyle = dot.color;
    context.beginPath();
    context.arc(dot.x, dot.y, 6, 0, Math.PI * 2);
    context.fill();
  }
  context.textBaseline = "middle";
  for (const text of layout.texts) {
    context.font = getFont(layout, text.font);
    context.textAlign = text.align;
    context.fillStyle = text.color;
    context.fillText(text.text, text.x, text.y);
  }

  return canvas;
}

function escapeXml(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function createCodeImageSvg(layout: CodeImageLayout) {
  const { background, window } = layout;
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${layout.width}" height="${layout.height}" viewBox="0 0 ${layout.width} ${layout.height}">`,
    "<defs>",
    '<filter id="shadow" x="-20%" y="-20%" width="140%" height="160%"><feDropShadow dx="0" dy="16" stdDeviation="20" flood-color="#000" flood-opacity="0.35"/></filter>',
  ];
  if (background.mode !== "transparent" && background.colors.length > 1) {
    parts.push(
      '<linearGradient id="background" x1="0" y1="0" x2="1" y2="1">',
      ...background.colors.map(function createStop(color, index) {
        return `<stop offset="${index / (background.colors.length - 1)}" stop-color="${color}"/>`;
      }),
      "</linearGradient>",
    );
  }
  parts.push("</defs>");
  if (background.mode !== "transparent") {
    const fill =
      background.colors.length > 1
        ? "url(#background)"
        : escapeXml(background.colors[0] ?? "#ffffff");
    parts.push(`<rect width="100%" height="100%" fill="${fill}"/>`);
  }
  parts.push(
    `<rect x="${window.x}" y="${window.y}" width="${window.width}" height="${window.height}" rx="${windowRadius}" fill="${window.color}" filter="url(#shadow)"/>`,
  );
  for (const dot of layout.dots) {
    parts.push(`<circle cx="${dot.x}" cy="${dot.y}" r="6" fill="${dot.color}"/>`);
  }
  const anchors = { left: "start", center: "middle", right: "end" } as const;
  for (const text of layout.texts) {
    const font =
      text.font === "code"
        ? `font-family='${codeFontFamily.replaceAll('"', "")}' font-size="${layout.fontSize}"`
        : `font-family='${titleFontFamily.replaceAll('"', "")}' font-size="13" font-weight="600"`;
    parts.push(
      `<text x="${text.x}" y="${text.y}" dominant-baseline="central" text-anchor="${anchors[text.align]}" xml:space="preserve" fill="${text.color}" ${font}>${escapeXml(text.text)}</text>`,
    );
  }
  parts.push("</svg>");
  return parts.join("\n");
}
