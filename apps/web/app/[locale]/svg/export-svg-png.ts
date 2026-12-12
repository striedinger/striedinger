const pngScale = 2;
const maximumPngSide = 4_096;
const fallbackSide = 300;

export async function exportSvgAsPng(
  source: string,
  width: number | null,
  height: number | null,
): Promise<Blob> {
  const image = new Image();
  image.src = createSvgDataUrl(withIntrinsicSize(source, width, height));
  await image.decode();
  const naturalWidth = width ?? (image.naturalWidth || fallbackSide);
  const naturalHeight = height ?? (image.naturalHeight || fallbackSide);
  const scale = Math.min(pngScale, maximumPngSide / Math.max(naturalWidth, naturalHeight));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(naturalHeight * scale));
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas is unavailable");
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise<Blob>(function encodePng(resolve, reject) {
    canvas.toBlob(function receivePng(blob) {
      if (blob) resolve(blob);
      else reject(new Error("PNG encoding failed"));
    }, "image/png");
  });
}

function withIntrinsicSize(source: string, width: number | null, height: number | null) {
  if (width === null || height === null) return source;
  const document = new DOMParser().parseFromString(source, "image/svg+xml");
  const root = document.documentElement;
  if (root.hasAttribute("width") && root.hasAttribute("height")) return source;
  root.setAttribute("width", String(width));
  root.setAttribute("height", String(height));
  return new XMLSerializer().serializeToString(document);
}

export function createSvgDataUrl(source: string) {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(source)}`;
}
