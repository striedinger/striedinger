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
] as const satisfies readonly {
  readonly angle: number;
  readonly colors: readonly [string, string];
}[];

export type StudioBackground =
  | { readonly kind: "transparent" }
  | { readonly color: string; readonly kind: "solid" }
  | {
      readonly angle: number;
      readonly colors: readonly [string, string];
      readonly kind: "gradient";
    };

export type AnnotationTool = "arrow" | "rectangle" | "text";

export type Annotation =
  | {
      readonly color: string;
      readonly id: string;
      readonly kind: "arrow";
      readonly x1: number;
      readonly x2: number;
      readonly y1: number;
      readonly y2: number;
    }
  | {
      readonly color: string;
      readonly id: string;
      readonly kind: "rectangle";
      readonly x1: number;
      readonly x2: number;
      readonly y1: number;
      readonly y2: number;
    }
  | {
      readonly color: string;
      readonly id: string;
      readonly kind: "text";
      readonly text: string;
      readonly x1: number;
      readonly y1: number;
    };

export interface StudioScene {
  readonly annotations: readonly Annotation[];
  readonly aspect: StudioAspect;
  readonly background: StudioBackground;
  readonly cornerRadius: number;
  readonly frame: StudioFrame;
  readonly frameTheme: "dark" | "light";
  readonly padding: number;
  readonly phoneCutout: "island" | "none" | "notch";
  readonly scale: number;
  readonly shadow: number;
  readonly title: string;
}
