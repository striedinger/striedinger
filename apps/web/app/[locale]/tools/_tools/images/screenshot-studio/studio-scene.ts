import type { StudioAspect, StudioFrame } from "./studio-layout";

export const gradientPresets = [
  { angle: 135, colors: ["#5e5ce6", "#bf5af2"] },
  { angle: 135, colors: ["#ff9f0a", "#ff375f"] },
  { angle: 135, colors: ["#30d158", "#0a84ff"] },
  { angle: 160, colors: ["#64d2ff", "#5e5ce6"] },
  { angle: 135, colors: ["#ffd60a", "#ff9f0a"] },
  { angle: 180, colors: ["#2c2c2e", "#000000"] },
  { angle: 135, colors: ["#fbc2eb", "#a6c1ee"] },
  { angle: 135, colors: ["#e0eafc", "#cfdef3"] },
] as const satisfies readonly { angle: number; colors: readonly [string, string] }[];

export type StudioBackground =
  | { kind: "transparent" }
  | { color: string; kind: "solid" }
  | { angle: number; colors: readonly [string, string]; kind: "gradient" };

export type AnnotationTool = "arrow" | "rectangle" | "text";

export type Annotation =
  | { color: string; id: string; kind: "arrow"; x1: number; x2: number; y1: number; y2: number }
  | { color: string; id: string; kind: "rectangle"; x1: number; x2: number; y1: number; y2: number }
  | { color: string; id: string; kind: "text"; text: string; x1: number; y1: number };

export interface StudioScene {
  annotations: readonly Annotation[];
  aspect: StudioAspect;
  background: StudioBackground;
  cornerRadius: number;
  frame: StudioFrame;
  frameTheme: "dark" | "light";
  padding: number;
  phoneCutout: "island" | "none" | "notch";
  scale: number;
  shadow: number;
  title: string;
}
