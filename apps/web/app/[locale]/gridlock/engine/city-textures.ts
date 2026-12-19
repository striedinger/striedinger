import { CanvasTexture, NearestFilter, RepeatWrapping, SRGBColorSpace, type Texture } from "three";

import type { ReadonlyValue } from "../../../../lib/values";

import { createSeededRandom, randomItem, type RandomSource } from "./seeded-random";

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

const warmLights = ["#ffd58a", "#ffe6b3", "#ffc56e", "#fff1d6", "#ffdca0"] as const;
const coolLights = ["#cfe8ff", "#e6f3ff", "#ffe6b3"] as const;

type FillRect = (color: string, x: number, y: number, width: number, height: number) => void;

function paintWindow(
  fillWall: FillRect,
  fillGlow: FillRect,
  random: RandomSource,
  bounds: readonly [number, number, number, number],
  style: FacadeStyle,
): void {
  const [x, y, width, height] = bounds;
  const lit = random() < (style === "glass" ? 0.42 : 0.34);
  const glow = randomItem(random, style === "glass" ? coolLights : warmLights);
  if (!lit) {
    fillWall(style === "glass" ? "#30445e" : "#2c3446", x, y, width, height);
    fillWall("rgba(255,255,255,0.12)", x, y, width * 0.45, height);
    return;
  }
  fillWall(glow, x, y, width, height);
  fillGlow(glow, x, y, width, height);
  if (random() < 0.5) {
    const shade = y + height * (0.2 + random() * 0.5);
    fillWall("rgba(60,40,30,0.55)", x, y, width, shade - y);
    fillGlow("#000", x, y, width, shade - y);
  }
}

export function createFacadeTextures(style: FacadeStyle, seed: number): FacadeTextures {
  const random = createSeededRandom(seed);
  const size = 512;
  const cell = size / 4;
  const wall = createCanvas(size, size);
  const glow = createCanvas(size, size);
  const { context } = wall;
  const emissive = glow.context;
  function fillWall(color: string, x: number, y: number, width: number, height: number): void {
    context.fillStyle = color;
    context.fillRect(x, y, width, height);
  }
  function fillGlow(color: string, x: number, y: number, width: number, height: number): void {
    emissive.fillStyle = color;
    emissive.fillRect(x, y, width, height);
  }
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, size, size);
  emissive.fillStyle = "#000000";
  emissive.fillRect(0, 0, size, size);
  for (let noise = 0; noise < 2600; noise += 1) {
    context.fillStyle = `rgba(0,0,0,${(random() * 0.06).toFixed(3)})`;
    context.fillRect(random() * size, random() * size, 2 + random() * 3, 2 + random() * 3);
  }
  for (let column = 0; column < 4; column += 1) {
    for (let row = 0; row < 4; row += 1) {
      const left = column * cell;
      const top = row * cell;
      if (style === "glass") {
        context.fillStyle = "#dfe7ef";
        context.fillRect(left, top, cell, cell);
        paintWindow(fillWall, fillGlow, random, [left + 4, top + 10, cell - 8, cell - 22], style);
        context.fillStyle = "#9fb0c2";
        context.fillRect(left + cell / 2 - 2, top + 10, 4, cell - 22);
      } else if (style === "brick") {
        context.fillStyle = "rgba(0,0,0,0.08)";
        for (let course = 0; course < cell; course += 8)
          context.fillRect(left, top + course, cell, 1);
        paintWindow(fillWall, fillGlow, random, [left + 30, top + 26, cell - 60, cell - 46], style);
        context.fillStyle = "#e9e2d8";
        context.fillRect(left + 24, top + cell - 22, cell - 48, 6);
        context.fillStyle = "#3b2f2a";
        context.fillRect(left + 22, top + 20, cell - 44, 6);
      } else {
        paintWindow(fillWall, fillGlow, random, [left + 26, top + 22, cell - 52, cell - 40], style);
        context.fillStyle = "rgba(0,0,0,0.14)";
        context.fillRect(left, top + cell - 8, cell, 4);
        context.fillStyle = "rgba(255,255,255,0.35)";
        context.fillRect(left + 20, top + cell - 18, cell - 40, 5);
      }
    }
  }
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, 18, 18);
  return { map: toTexture(wall.canvas, true), emissiveMap: toTexture(glow.canvas, true) };
}

export function createStorefrontTextures(seed: number): FacadeTextures {
  const random = createSeededRandom(seed);
  const wall = createCanvas(512, 128);
  const glow = createCanvas(512, 128);
  const awningColors = ["#d62828", "#1f7a4d", "#264c99", "#f2a900", "#7b2cbf", "#e85d04"] as const;
  wall.context.fillStyle = "#3a332f";
  wall.context.fillRect(0, 0, 512, 128);
  glow.context.fillStyle = "#000";
  glow.context.fillRect(0, 0, 512, 128);
  for (let shop = 0; shop < 4; shop += 1) {
    const left = shop * 128;
    const light = randomItem(random, ["#ffe2a6", "#fff5dc", "#ffd17a", "#d9f1ff"]);
    wall.context.fillStyle = light;
    wall.context.fillRect(left + 10, 40, 74, 74);
    glow.context.fillStyle = light;
    glow.context.fillRect(left + 10, 40, 74, 74);
    wall.context.fillStyle = "#1c1a19";
    wall.context.fillRect(left + 92, 48, 26, 80);
    const sign = randomItem(random, awningColors);
    wall.context.fillStyle = sign;
    wall.context.fillRect(left + 4, 6, 120, 26);
    glow.context.fillStyle = random() < 0.6 ? sign : "#000";
    glow.context.fillRect(left + 4, 6, 120, 26);
    wall.context.fillStyle = "rgba(255,255,255,0.85)";
    for (let letter = 0; letter < 5; letter += 1) {
      wall.context.fillRect(left + 16 + letter * 20, 14, 12, 10);
    }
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

export function createCheckerTexture(): CanvasTexture {
  const { canvas, context } = createCanvas(128, 16);
  for (let column = 0; column < 16; column += 1) {
    for (let row = 0; row < 2; row += 1) {
      context.fillStyle = (column + row) % 2 === 0 ? "#ffffff" : "#111111";
      context.fillRect(column * 8, row * 8, 8, 8);
    }
  }
  const texture = toTexture(canvas, false);
  texture.magFilter = NearestFilter;
  return texture;
}

export function createBannerTexture(title: string): CanvasTexture {
  const { canvas, context } = createCanvas(1024, 160);
  context.fillStyle = "#ffcc00";
  context.fillRect(0, 0, 1024, 160);
  context.fillStyle = "#111111";
  for (let square = 0; square < 64; square += 1) {
    context.fillRect(square * 16, (square % 2) * 10, 10, 10);
    context.fillRect(square * 16 + 8, 140 + (square % 2) * 10, 10, 10);
  }
  context.font = "900 76px system-ui, -apple-system, sans-serif";
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(title, 512, 82, 960);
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
