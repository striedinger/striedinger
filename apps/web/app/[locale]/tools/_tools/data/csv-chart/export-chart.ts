import { downloadBlob } from "../../../../../../lib/download-blob";
const inlinedProperties = [
  "fill",
  "fill-opacity",
  "stroke",
  "stroke-opacity",
  "stroke-width",
  "stroke-dasharray",
  "opacity",
  "font-family",
  "font-size",
  "font-weight",
  "text-anchor",
  "dominant-baseline",
] as const;

function serializeChartSvg<SvgType extends SVGSVGElement>(
  svg: Readonly<SvgType>,
  background: string,
) {
  const clone = svg.cloneNode(true);
  if (!(clone instanceof SVGSVGElement)) throw new TypeError("Expected an SVG element");
  const sources = [svg, ...svg.querySelectorAll("*")];
  const targets = [clone, ...clone.querySelectorAll("*")];
  for (const [index, source] of sources.entries()) {
    const target = targets[index];
    if (!(target instanceof SVGElement)) continue;
    const style = getComputedStyle(source);
    for (const property of inlinedProperties) {
      const value = style.getPropertyValue(property);
      if (value) target.style.setProperty(property, value);
    }
    target.removeAttribute("class");
    target.removeAttribute("tabindex");
  }
  const { height, width } = svg.getBoundingClientRect();
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", String(Math.round(width)));
  clone.setAttribute("height", String(Math.round(height)));
  const backdrop = document.createElementNS("http://www.w3.org/2000/svg", "rect");
  backdrop.setAttribute("width", "100%");
  backdrop.setAttribute("height", "100%");
  backdrop.setAttribute("fill", background);
  clone.insertBefore(backdrop, clone.firstChild);
  return { height, svg: new XMLSerializer().serializeToString(clone), width };
}

async function renderSvgToPng(svg: string, width: number, height: number) {
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const scale = 2;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(width * scale);
    canvas.height = Math.round(height * scale);
    const context = canvas.getContext("2d");
    if (!context) return null;
    context.scale(scale, scale);
    context.drawImage(image, 0, 0, width, height);
    return await new Promise<Blob | null>(function encode(resolve) {
      canvas.toBlob(resolve, "image/png");
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

export async function downloadChart<SvgType extends SVGSVGElement>(
  svg: Readonly<SvgType>,
  background: string,
  format: "png" | "svg",
  fileName: string,
) {
  const serialized = serializeChartSvg(svg, background);
  if (format === "svg") {
    downloadBlob(new Blob([serialized.svg], { type: "image/svg+xml" }), `${fileName}.svg`);
    return;
  }
  const png = await renderSvgToPng(serialized.svg, serialized.width, serialized.height);
  if (png) downloadBlob(png, `${fileName}.png`);
}
