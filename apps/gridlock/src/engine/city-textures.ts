import { CanvasTexture, RepeatWrapping, SRGBColorSpace, type Texture } from "three";

import type { ReadonlyValue } from "../lib/values";

import { createSeededRandom, randomItem } from "./seeded-random";

export type FacadeStyle = "brick" | "glass" | "stone";

export interface FacadeTextures {
  readonly map: Texture;
  readonly emissiveMap: Texture;
}

function createCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (context === null) throw new Error("Canvas 2D is unavailable");
  return { canvas, context };
}

function toTexture<Canvas extends HTMLCanvasElement>(
  canvas: ReadonlyValue<Canvas>,
  repeat: boolean,
  color = true,
): CanvasTexture {
  const texture = new CanvasTexture(canvas);
  if (repeat) {
    texture.wrapS = RepeatWrapping;
    texture.wrapT = RepeatWrapping;
  }
  if (color) texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

export function createWallTexture(style: FacadeStyle, seed: number): CanvasTexture {
  const random = createSeededRandom(seed);
  const size = 512;
  const { canvas, context } = createCanvas(size, size);
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, size, size);
  if (style === "brick") {
    const courseHeight = 6;
    for (let row = 0; row * courseHeight < size; row += 1) {
      const shift = row % 2 === 0 ? 0 : 7;
      for (let column = -1; column * 14 < size; column += 1) {
        const shade = 0.86 + random() * 0.2;
        const tone = Math.round(255 * Math.min(1, shade));
        context.fillStyle = `rgb(${String(tone)},${String(Math.round(tone * 0.97))},${String(Math.round(tone * 0.95))})`;
        context.fillRect(column * 14 + shift, row * courseHeight, 13, courseHeight - 1);
      }
    }
    context.fillStyle = "rgba(255,255,255,0.35)";
    for (let row = 0; row < 4; row += 1) context.fillRect(0, row * 128 + 4, size, 5);
  } else if (style === "stone") {
    for (let row = 0; row < 32; row += 1) {
      const shift = row % 2 === 0 ? 0 : 24;
      for (let column = -1; column < 11; column += 1) {
        const tone = Math.round(232 + random() * 23);
        context.fillStyle = `rgb(${String(tone)},${String(tone)},${String(tone - 6)})`;
        context.fillRect(column * 48 + shift, row * 16, 47, 15);
      }
    }
    context.fillStyle = "rgba(0,0,0,0.12)";
    for (let row = 0; row < 4; row += 1) context.fillRect(0, row * 128 + 120, size, 3);
  } else {
    for (let column = 0; column < 8; column += 1) {
      const tone = Math.round(225 + random() * 25);
      context.fillStyle = `rgb(${String(tone)},${String(tone + 3)},${String(Math.min(255, tone + 8))})`;
      context.fillRect(column * 64, 0, 64, size);
    }
    context.fillStyle = "rgba(0,0,0,0.18)";
    for (let column = 0; column < 8; column += 1) context.fillRect(column * 64, 0, 2, size);
  }
  for (let streak = 0; streak < 70; streak += 1) {
    const x = random() * size;
    const width = 2 + random() * 10;
    const gradient = context.createLinearGradient(0, 0, 0, size);
    const alpha = (0.03 + random() * 0.08).toFixed(3);
    gradient.addColorStop(0, `rgba(40,32,28,${alpha})`);
    gradient.addColorStop(1, "rgba(40,32,28,0)");
    context.fillStyle = gradient;
    context.fillRect(x, random() * size, width, size);
  }
  for (let speck = 0; speck < 3000; speck += 1) {
    context.fillStyle = `rgba(0,0,0,${(random() * 0.07).toFixed(3)})`;
    context.fillRect(random() * size, random() * size, 1 + random() * 3, 1 + random() * 3);
  }
  return toTexture(canvas, true);
}

const shopNames = [
  "DELI",
  "PIZZA",
  "BAGELS",
  "PHARMACY",
  "CAFE",
  "GROCERY",
  "LAUNDROMAT",
  "BODEGA",
  "HARDWARE",
  "SUSHI",
  "FLOWERS",
  "OPTICAL",
  "SHOES",
  "BOOKS",
  "NOODLES",
  "DINER",
] as const;

const signColors = ["#c1121f", "#1f7a4d", "#264c99", "#e09f00", "#6a2c91", "#d9480f", "#1b1b1f"];
const roomLights = ["#ffe2a6", "#fff5dc", "#ffd17a", "#d9f1ff", "#ffe9c4"] as const;

export function createStorefrontTextures(seed: number): FacadeTextures {
  const random = createSeededRandom(seed);
  const width = 1024;
  const height = 128;
  const wall = createCanvas(width, height);
  const glow = createCanvas(width, height);
  const paint = wall.context;
  const light = glow.context;
  paint.fillStyle = "#2f2a27";
  paint.fillRect(0, 0, width, height);
  light.fillStyle = "#000";
  light.fillRect(0, 0, width, height);
  for (let shop = 0; shop < 8; shop += 1) {
    const left = shop * 128;
    paint.fillStyle = "#4a403a";
    paint.fillRect(left, 0, 8, height);
    const sign = randomItem(random, signColors);
    paint.fillStyle = sign;
    paint.fillRect(left + 10, 6, 108, 24);
    const name = randomItem(random, shopNames);
    paint.fillStyle = sign === "#e09f00" ? "#1b1b1f" : "#fff6e0";
    paint.font = `bold ${String(name.length > 7 ? 13 : 18)}px sans-serif`;
    paint.textAlign = "center";
    paint.textBaseline = "middle";
    paint.fillText(name, left + 64, 19);
    if (random() < 0.7) {
      light.fillStyle = sign;
      light.fillRect(left + 10, 6, 108, 24);
      light.fillStyle = "#ffffff";
      light.font = paint.font;
      light.textAlign = "center";
      light.textBaseline = "middle";
      light.fillText(name, left + 64, 19);
    }
    const closed = random() < 0.18;
    const room = randomItem(random, roomLights);
    if (closed) {
      paint.fillStyle = "#8c8f94";
      paint.fillRect(left + 12, 36, 104, 92);
      paint.fillStyle = "rgba(0,0,0,0.25)";
      for (let slat = 38; slat < height; slat += 5) paint.fillRect(left + 12, slat, 104, 1);
      continue;
    }
    paint.fillStyle = room;
    paint.fillRect(left + 12, 40, 72, 70);
    light.fillStyle = room;
    light.fillRect(left + 12, 40, 72, 70);
    paint.fillStyle = "rgba(60,40,30,0.45)";
    light.fillStyle = "rgba(0,0,0,0.45)";
    for (let shelf = 0; shelf < 3; shelf += 1) {
      paint.fillRect(left + 16, 58 + shelf * 16, 64, 5);
      light.fillRect(left + 16, 58 + shelf * 16, 64, 5);
    }
    paint.fillStyle = "#1c1a19";
    paint.fillRect(left + 12, 108, 72, 20);
    paint.fillRect(left + 46, 40, 3, 70);
    paint.fillStyle = "#151413";
    paint.fillRect(left + 90, 40, 28, 88);
    paint.fillStyle = room;
    paint.fillRect(left + 94, 46, 20, 42);
    light.fillStyle = room;
    light.fillRect(left + 94, 46, 20, 42);
  }
  return { map: toTexture(wall.canvas, true), emissiveMap: toTexture(glow.canvas, true) };
}

export function createAsphaltTexture(seed: number): CanvasTexture {
  const random = createSeededRandom(seed);
  const { canvas, context } = createCanvas(256, 256);
  context.fillStyle = "#43464f";
  context.fillRect(0, 0, 256, 256);
  for (let speck = 0; speck < 5000; speck += 1) {
    const shade = Math.floor(50 + random() * 50);
    context.fillStyle = `rgba(${shade},${shade},${shade + 6},0.5)`;
    context.fillRect(random() * 256, random() * 256, 1.5, 1.5);
  }
  context.strokeStyle = "rgba(20,20,24,0.55)";
  context.lineWidth = 1.2;
  for (let crack = 0; crack < 7; crack += 1) {
    let x = random() * 256;
    let y = random() * 256;
    context.beginPath();
    context.moveTo(x, y);
    for (let step = 0; step < 6; step += 1) {
      x += (random() - 0.5) * 30;
      y += (random() - 0.5) * 30;
      context.lineTo(x, y);
    }
    context.stroke();
  }
  context.fillStyle = "rgba(30,30,34,0.35)";
  for (let patch = 0; patch < 4; patch += 1) {
    context.fillRect(random() * 220, random() * 220, 20 + random() * 30, 14 + random() * 20);
  }
  return toTexture(canvas, true);
}

export function createSidewalkTexture(): CanvasTexture {
  const { canvas, context } = createCanvas(128, 128);
  context.fillStyle = "#b9b3aa";
  context.fillRect(0, 0, 128, 128);
  context.fillStyle = "rgba(0,0,0,0.16)";
  for (let line = 0; line < 128; line += 32) {
    context.fillRect(line, 0, 2, 128);
    context.fillRect(0, line, 128, 2);
  }
  context.fillStyle = "rgba(255,255,255,0.08)";
  context.fillRect(40, 40, 30, 20);
  return toTexture(canvas, true);
}

export interface BillboardCopy {
  readonly text: string;
  readonly foreground: string;
  readonly background: string;
}

export const billboardCopy: readonly BillboardCopy[] = [
  { text: "SHOWTIME", foreground: "#ff2e7e", background: "#2b0a3d" },
  { text: "HOT PRETZELS", foreground: "#ffcc00", background: "#b3261e" },
  { text: "SKYLINE SODA", foreground: "#2ee6d6", background: "#0b3b66" },
  { text: "BROADWAY LIVE", foreground: "#ffffff", background: "#d62828" },
  { text: "BIG APPLE", foreground: "#ff5a36", background: "#111111" },
  { text: "NEON NIGHTS", foreground: "#ff9ef5", background: "#111d4a" },
  { text: "24/7 DELI", foreground: "#111111", background: "#ffd23f" },
  { text: "GRIDLOCK GP", foreground: "#ffcc00", background: "#000000" },
  { text: "ROOFTOP JAZZ", foreground: "#ffd9a6", background: "#4d1d8c" },
  { text: "BAGELS!", foreground: "#3a2618", background: "#f4c06b" },
  { text: "TAXI TV", foreground: "#000000", background: "#ffcc00" },
  { text: "CITY LIGHTS", foreground: "#9effa0", background: "#0f2a1c" },
];

export function createBillboardTexture(copy: BillboardCopy, seed: number): CanvasTexture {
  const random = createSeededRandom(seed);
  const { canvas, context } = createCanvas(512, 256);
  const gradient = context.createLinearGradient(0, 0, 512, 256);
  gradient.addColorStop(0, copy.background);
  gradient.addColorStop(1, "#000000");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 512, 256);
  context.globalAlpha = 0.22;
  context.fillStyle = copy.foreground;
  for (let shape = 0; shape < 7; shape += 1) {
    context.beginPath();
    context.arc(random() * 512, random() * 256, 20 + random() * 80, 0, Math.PI * 2);
    context.fill();
  }
  context.globalAlpha = 1;
  context.font = `900 ${copy.text.length > 10 ? 62 : 84}px system-ui, -apple-system, sans-serif`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.shadowColor = copy.foreground;
  context.shadowBlur = 24;
  context.fillText(copy.text, 256, 132, 470);
  context.shadowBlur = 0;
  context.strokeStyle = copy.foreground;
  context.lineWidth = 10;
  context.strokeRect(10, 10, 492, 236);
  return toTexture(canvas, true);
}

export function createStripeTexture(): CanvasTexture {
  const { canvas, context } = createCanvas(128, 32);
  for (let stripe = -1; stripe < 9; stripe += 1) {
    context.fillStyle = stripe % 2 === 0 ? "#ffffff" : "#ff6a1a";
    context.beginPath();
    context.moveTo(stripe * 16, 0);
    context.lineTo(stripe * 16 + 16, 0);
    context.lineTo(stripe * 16, 32);
    context.lineTo(stripe * 16 - 16, 32);
    context.fill();
  }
  return toTexture(canvas, true);
}

export function createChevronTexture(background: string, foreground: string): CanvasTexture {
  const { canvas, context } = createCanvas(256, 128);
  context.fillStyle = background;
  context.fillRect(0, 0, 256, 128);
  context.fillStyle = foreground;
  for (const offset of [-48, 0, 48]) {
    context.beginPath();
    context.moveTo(80 + offset, 22);
    context.lineTo(128 + offset, 64);
    context.lineTo(80 + offset, 106);
    context.lineTo(104 + offset, 106);
    context.lineTo(152 + offset, 64);
    context.lineTo(104 + offset, 22);
    context.fill();
  }
  context.strokeStyle = foreground;
  context.lineWidth = 10;
  context.strokeRect(5, 5, 246, 118);
  return toTexture(canvas, false);
}

export function createGlowTexture(): CanvasTexture {
  const { canvas, context } = createCanvas(64, 64);
  const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, "rgba(255,255,255,1)");
  gradient.addColorStop(0.4, "rgba(255,255,255,0.45)");
  gradient.addColorStop(1, "rgba(255,255,255,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 64);
  return toTexture(canvas, false);
}

export function createLabelTexture(text: string, color: string): CanvasTexture {
  const { canvas, context } = createCanvas(256, 64);
  context.font = "800 34px system-ui, -apple-system, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.lineWidth = 8;
  context.strokeStyle = "rgba(0,0,0,0.85)";
  context.strokeText(text, 128, 32, 240);
  context.fillStyle = color;
  context.fillText(text, 128, 32, 240);
  return toTexture(canvas, false);
}
