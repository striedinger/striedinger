import { getRouteColor, getRouteTextColor } from "../route-colors";
import { subwayRoutes } from "./subway-map-data";

export const atlasColumns = 8;
export const atlasRows = 4;

const cellSize = 128;
const cellByRoute = new Map<string, number>(
  subwayRoutes.map(function toCell(route, index) {
    return [route, index];
  }),
);

export function getRouteCell(route: string): number {
  return cellByRoute.get(route) ?? cellByRoute.get("S") ?? 0;
}

export function createRouteAtlas(): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  canvas.width = atlasColumns * cellSize;
  canvas.height = atlasRows * cellSize;
  const context = canvas.getContext("2d");
  if (!context) return canvas;
  context.textAlign = "center";
  context.textBaseline = "alphabetic";
  for (const [route, cell] of cellByRoute) {
    const x = ((cell % atlasColumns) + 0.5) * cellSize;
    const y = (Math.floor(cell / atlasColumns) + 0.5) * cellSize;
    for (const [radius, color] of [
      [60, "#ffffff"],
      [52, getRouteColor(route)],
    ] as const) {
      context.beginPath();
      context.arc(x, y, radius, 0, Math.PI * 2);
      context.fillStyle = color;
      context.fill();
    }
    context.fillStyle = getRouteTextColor(route);
    context.font = `700 ${route.length > 1 ? 56 : 74}px Helvetica, Arial, sans-serif`;
    const metrics = context.measureText(route);
    context.fillText(
      route,
      x,
      y + (metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent) / 2,
    );
  }
  return canvas;
}
