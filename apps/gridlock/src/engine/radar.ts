import type { ReadonlyValue } from "../lib/values";
import type { CityMap } from "../map/city-map";

export interface RadarBlip {
  readonly x: number;
  readonly z: number;
  readonly kind: "box" | "rival";
}

export interface RadarCenter {
  readonly x: number;
  readonly z: number;
  readonly heading: number;
}

const radarRange = 190;
const pixelsPerMeter = 0.7;

function drawLines<Context extends CanvasRenderingContext2D>(
  context: ReadonlyValue<Context>,
  line: readonly number[],
  toPixel: (x: number, z: number) => readonly [number, number],
): void {
  context.beginPath();
  for (let index = 0; index + 1 < line.length; index += 2) {
    const [x, y] = toPixel(line[index] ?? 0, line[index + 1] ?? 0);
    if (index === 0) context.moveTo(x, y);
    else context.lineTo(x, y);
  }
}

function renderMap(map: CityMap): HTMLCanvasElement {
  const { bounds } = map;
  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil((bounds.maximumX - bounds.minimumX) * pixelsPerMeter);
  canvas.height = Math.ceil((bounds.maximumZ - bounds.minimumZ) * pixelsPerMeter);
  const context = canvas.getContext("2d");
  if (context === null) return canvas;
  function toPixel(x: number, z: number): readonly [number, number] {
    return [(x - bounds.minimumX) * pixelsPerMeter, (z - bounds.minimumZ) * pixelsPerMeter];
  }
  context.fillStyle = "rgba(40, 92, 128, 0.85)";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.fillStyle = "rgba(24, 26, 44, 0.92)";
  drawLines(context, map.data.land, toPixel);
  context.fill();
  context.fillStyle = "rgba(92, 170, 96, 0.55)";
  for (const area of map.data.areas) {
    drawLines(context, area.outline, toPixel);
    context.fill();
  }
  context.lineCap = "round";
  context.lineJoin = "round";
  for (const road of map.data.roads) {
    context.strokeStyle =
      road.kind === "plaza" ? "rgba(255, 230, 190, 0.3)" : "rgba(255, 255, 255, 0.32)";
    context.lineWidth = Math.max(2, road.width * pixelsPerMeter);
    drawLines(context, road.line, toPixel);
    context.stroke();
  }
  return canvas;
}

export class Radar<Canvas extends HTMLCanvasElement> {
  private readonly canvas: ReadonlyValue<Canvas>;
  private readonly map: CityMap;
  private readonly picture: HTMLCanvasElement;

  constructor(canvas: ReadonlyValue<Canvas>, map: CityMap) {
    this.canvas = canvas;
    this.map = map;
    this.picture = renderMap(map);
  }

  draw(center: RadarCenter, blips: readonly RadarBlip[]): void {
    const context = this.canvas.getContext("2d");
    if (context === null) return;
    const size = Math.round(this.canvas.clientWidth * Math.min(2, window.devicePixelRatio));
    if (size === 0) return;
    if (context.canvas.width !== size || context.canvas.height !== size) {
      context.canvas.width = size;
      context.canvas.height = size;
    }
    const radius = size / 2;
    const scale = radius / radarRange;
    const sin = Math.sin(center.heading);
    const cos = Math.cos(center.heading);
    function toScreen(x: number, z: number): readonly [number, number] {
      const deltaX = x - center.x;
      const deltaZ = z - center.z;
      const forward = deltaX * sin + deltaZ * cos;
      const right = -deltaX * cos + deltaZ * sin;
      return [radius + right * scale, radius - forward * scale];
    }
    context.clearRect(0, 0, size, size);
    context.save();
    context.beginPath();
    context.arc(radius, radius, radius, 0, Math.PI * 2);
    context.clip();
    context.save();
    context.translate(radius, radius);
    context.rotate(center.heading);
    context.scale(-scale / pixelsPerMeter, -scale / pixelsPerMeter);
    context.translate(
      -(center.x - this.map.bounds.minimumX) * pixelsPerMeter,
      -(center.z - this.map.bounds.minimumZ) * pixelsPerMeter,
    );
    context.drawImage(this.picture, 0, 0);
    context.restore();
    for (const blip of blips) {
      const [x, y] = toScreen(blip.x, blip.z);
      const edge = Math.hypot(x - radius, y - radius);
      const limit = radius - 4;
      if (edge > limit && blip.kind === "box") continue;
      const pull = edge > limit ? limit / edge : 1;
      context.fillStyle = blip.kind === "box" ? "#ff4d4d" : "#ffffff";
      context.globalAlpha = pull < 1 ? 0.55 : 1;
      context.beginPath();
      context.arc(
        radius + (x - radius) * pull,
        radius + (y - radius) * pull,
        blip.kind === "box" ? size * 0.028 : size * 0.035,
        0,
        Math.PI * 2,
      );
      context.fill();
    }
    context.globalAlpha = 1;
    context.fillStyle = "#ff9f0a";
    context.beginPath();
    context.moveTo(radius, radius - size * 0.06);
    context.lineTo(radius + size * 0.045, radius + size * 0.045);
    context.lineTo(radius - size * 0.045, radius + size * 0.045);
    context.closePath();
    context.fill();
    context.restore();
  }
}
