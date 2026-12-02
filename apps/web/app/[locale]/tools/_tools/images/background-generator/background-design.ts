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
  color: string;
  id: string;
  /** Horizontal position from 0 to 100 percent. */
  x: number;
  /** Vertical position from 0 to 100 percent. */
  y: number;
}

export interface MeshDesign {
  base: string;
  points: MeshPoint[];
  /** How far each color reaches before fading out, from 20 to 100 percent. */
  spread: number;
}

interface GradientStop {
  color: string;
  id: string;
  position: number;
}

export interface GradientDesign {
  angle: number;
  kind: "linear" | "radial-circle" | "radial-ellipse";
  stops: GradientStop[];
}

export interface PatternDesign {
  background: string;
  foreground: string;
  rotation: number;
  /** The size of one repeat, in pixels. */
  scale: number;
  /** Line width or dot radius, in pixels. */
  thickness: number;
  type: PatternType;
}

export interface NoiseDesign {
  base: string;
  colored: boolean;
  /** 1 to 100: grain size for grain noise, detail for turbulence. */
  frequency: number;
  kind: "grain" | "turbulence";
  opacity: number;
  seed: number;
}

export interface BackgroundDesign {
  gradient: GradientDesign;
  mesh: MeshDesign;
  mode: BackgroundMode;
  noise: NoiseDesign;
  pattern: PatternDesign;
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
