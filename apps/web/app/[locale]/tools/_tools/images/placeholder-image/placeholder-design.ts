export interface PlaceholderDesign {
  readonly background: string;
  readonly fontSize: number;
  readonly height: number;
  readonly text: string;
  readonly textColor: string;
  readonly width: number;
}

export const maxPlaceholderSize = 8000;

export function resolvePlaceholderText(
  design: Pick<PlaceholderDesign, "height" | "text" | "width">,
) {
  const template = design.text.trim() || "{width}×{height}";
  return template
    .replaceAll("{width}", String(design.width))
    .replaceAll("{height}", String(design.height));
}

export function getAutoFontSize(width: number, height: number, text: string) {
  const characters = Math.max(1, Array.from(text).length);
  const byWidth = (width * 0.8) / (characters * 0.6);
  const byHeight = height * 0.4;
  return Math.max(6, Math.floor(Math.min(byWidth, byHeight)));
}

function escapeXml(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function createPlaceholderSvg(design: PlaceholderDesign) {
  const text = resolvePlaceholderText(design);
  const fontSize =
    design.fontSize > 0 ? design.fontSize : getAutoFontSize(design.width, design.height, text);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${design.width}" height="${design.height}" viewBox="0 0 ${design.width} ${design.height}"><rect width="100%" height="100%" fill="${escapeXml(design.background)}"/><text x="50%" y="50%" fill="${escapeXml(design.textColor)}" font-family="system-ui, -apple-system, Segoe UI, Roboto, sans-serif" font-size="${fontSize}" font-weight="600" text-anchor="middle" dominant-baseline="central">${escapeXml(text)}</text></svg>`;
}

export function parseSizeList(text: string) {
  const sizes: { readonly height: number; readonly width: number }[] = [];
  for (const match of text.matchAll(/(\d{1,5})\s*[x×*]\s*(\d{1,5})/giu)) {
    const width = Number(match[1]);
    const height = Number(match[2]);
    if (width > 0 && height > 0 && width <= maxPlaceholderSize && height <= maxPlaceholderSize) {
      sizes.push({ width, height });
    }
  }
  return sizes;
}
