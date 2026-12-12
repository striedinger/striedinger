export const backgroundModes = ["mesh", "gradient", "pattern", "noise"] as const;
export type BackgroundMode = (typeof backgroundModes)[number];

export const patternTypes = [
  "dots",
  "polka",
  "grid",
  "stripes",
  "diagonal",
  "checks",
  "waves",
  "zigzag",
  "triangles",
  "hexagons",
] as const;
export type PatternType = (typeof patternTypes)[number];

export interface MeshPoint {
  readonly color: string;
  readonly id: string;
  readonly x: number;
  readonly y: number;
}

export interface MeshDesign {
  readonly base: string;
  readonly points: readonly MeshPoint[];
  readonly spread: number;
}

interface GradientStop {
  readonly color: string;
  readonly id: string;
  readonly position: number;
}

export interface GradientDesign {
  readonly angle: number;
  readonly kind: "linear" | "radial-circle" | "radial-ellipse";
  readonly stops: readonly GradientStop[];
}

export interface PatternDesign {
  readonly background: string;
  readonly foreground: string;
  readonly rotation: number;
  readonly scale: number;
  readonly thickness: number;
  readonly type: PatternType;
}

export interface NoiseDesign {
  readonly base: string;
  readonly colored: boolean;
  readonly frequency: number;
  readonly kind: "grain" | "turbulence";
  readonly opacity: number;
  readonly seed: number;
}

export interface BackgroundDesign {
  readonly gradient: GradientDesign;
  readonly mesh: MeshDesign;
  readonly mode: BackgroundMode;
  readonly noise: NoiseDesign;
  readonly pattern: PatternDesign;
}

export const defaultBackgroundDesign: BackgroundDesign = {
  mode: "mesh",
  mesh: {
    base: "#0b1026",
    spread: 60,
    points: [
      { id: "a", x: 12, y: 18, color: "#ff2d55" },
      { id: "b", x: 85, y: 12, color: "#5856d6" },
      { id: "c", x: 72, y: 88, color: "#30b0c7" },
      { id: "d", x: 20, y: 80, color: "#ff9500" },
    ],
  },
  gradient: {
    kind: "linear",
    angle: 135,
    stops: [
      { id: "a", color: "#ff5f6d", position: 0 },
      { id: "b", color: "#ffc371", position: 100 },
    ],
  },
  pattern: {
    type: "dots",
    foreground: "#5856d6",
    background: "#f2f2f7",
    scale: 32,
    thickness: 4,
    rotation: 0,
  },
  noise: { kind: "grain", base: "#1c1c1e", colored: false, opacity: 35, frequency: 20, seed: 7 },
};
