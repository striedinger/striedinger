export const fontIds = ["system", "serif", "rounded", "mono", "condensed"] as const;

export type FontId = (typeof fontIds)[number];

export const fontStacks: Readonly<Record<FontId, string>> = {
  system:
    '-apple-system, BlinkMacSystemFont, "SF Pro Display", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif',
  serif: '"New York", "Iowan Old Style", Georgia, "Times New Roman", serif',
  rounded: 'ui-rounded, "SF Pro Rounded", "Arial Rounded MT Bold", "Nunito", system-ui, sans-serif',
  mono: 'ui-monospace, "SF Mono", Menlo, Consolas, "Liberation Mono", monospace',
  condensed:
    '"Avenir Next Condensed", "Arial Narrow", "Roboto Condensed", "Helvetica Neue", sans-serif',
};

export interface GradientPreset {
  readonly angle: number;
  readonly glow: string | null;
  readonly id: string;
  readonly stops: readonly string[];
}

export const gradientPresets: readonly GradientPreset[] = [
  { id: "sunrise", angle: 135, stops: ["#ff9a5a", "#ff4f81", "#8f3bff"], glow: null },
  {
    id: "ocean",
    angle: 160,
    stops: ["#0b1d51", "#1565c0", "#26c6da"],
    glow: "rgb(120 220 255 / 0.35)",
  },
  { id: "mint", angle: 120, stops: ["#d7fbe8", "#9ee6c3", "#3fbf9b"], glow: null },
  {
    id: "night",
    angle: 180,
    stops: ["#0f0c29", "#302b63", "#24243e"],
    glow: "rgb(160 120 255 / 0.4)",
  },
  { id: "citrus", angle: 110, stops: ["#fff3b0", "#ffd166", "#ff9f1c"], glow: null },
  {
    id: "graphite",
    angle: 150,
    stops: ["#1c1c1e", "#3a3a3c", "#1c1c1e"],
    glow: "rgb(255 255 255 / 0.12)",
  },
  { id: "berry", angle: 145, stops: ["#3a0ca3", "#7209b7", "#f72585"], glow: null },
  { id: "paper", angle: 90, stops: ["#fbf7f0", "#f1e9dc"], glow: null },
  { id: "forest", angle: 135, stops: ["#0b3d2e", "#1f6f50", "#a3c96b"], glow: null },
  {
    id: "sky",
    angle: 180,
    stops: ["#cfe8ff", "#7fb8ff", "#3d7bff"],
    glow: "rgb(255 255 255 / 0.35)",
  },
];

type BackgroundKind = "solid" | "gradient" | "image";
export type TextAlign = "left" | "center" | "right";
export type VerticalPosition = "top" | "middle" | "bottom";
export type LogoPosition = "top-left" | "top-right" | "bottom-left" | "bottom-right";

export interface SocialDesign {
  readonly align: TextAlign;
  readonly autoFit: boolean;
  readonly backgroundColor: string;
  readonly backgroundKind: BackgroundKind;
  readonly badge: string;
  readonly badgeColor: string;
  readonly badgeTextColor: string;
  readonly font: FontId;
  readonly gradientId: string;
  readonly headline: string;
  readonly imageBlur: number;
  readonly imageDim: number;
  readonly imageFit: "cover" | "contain";
  readonly imageFocusX: number;
  readonly imageFocusY: number;
  readonly logoPosition: LogoPosition;
  readonly logoScale: number;
  readonly logoShape: "square" | "circle";
  readonly shadow: boolean;
  readonly subtitle: string;
  readonly textColor: string;
  readonly textScale: number;
  readonly vertical: VerticalPosition;
  readonly weight: number;
}

export const defaultDesign: SocialDesign = {
  align: "left",
  autoFit: true,
  backgroundColor: "#111114",
  backgroundKind: "gradient",
  badge: "",
  badgeColor: "#ffffff",
  badgeTextColor: "#111114",
  font: "system",
  gradientId: "sunrise",
  headline: "",
  imageBlur: 0,
  imageDim: 0.35,
  imageFit: "cover",
  imageFocusX: 0.5,
  imageFocusY: 0.5,
  logoPosition: "top-left",
  logoScale: 1,
  logoShape: "circle",
  shadow: false,
  subtitle: "",
  textColor: "#ffffff",
  textScale: 1,
  vertical: "middle",
  weight: 800,
};

export const templateIds = [
  "bold",
  "minimal",
  "editorial",
  "neon",
  "announcement",
  "quote",
] as const;

export type TemplateId = (typeof templateIds)[number];

export const templates: Readonly<Record<TemplateId, Partial<SocialDesign>>> = {
  bold: {
    align: "left",
    backgroundKind: "gradient",
    gradientId: "sunrise",
    font: "system",
    weight: 900,
    textColor: "#ffffff",
    vertical: "bottom",
    shadow: true,
    badgeColor: "#ffffff",
    badgeTextColor: "#1c1c1e",
  },
  minimal: {
    align: "left",
    backgroundKind: "solid",
    backgroundColor: "#f5f5f7",
    font: "system",
    weight: 600,
    textColor: "#1c1c1e",
    vertical: "middle",
    shadow: false,
    badgeColor: "#1c1c1e",
    badgeTextColor: "#ffffff",
  },
  editorial: {
    align: "center",
    backgroundKind: "gradient",
    gradientId: "paper",
    font: "serif",
    weight: 700,
    textColor: "#2b2118",
    vertical: "middle",
    shadow: false,
    badgeColor: "#b3261e",
    badgeTextColor: "#ffffff",
  },
  neon: {
    align: "center",
    backgroundKind: "gradient",
    gradientId: "night",
    font: "rounded",
    weight: 800,
    textColor: "#7df9ff",
    vertical: "middle",
    shadow: true,
    badgeColor: "#ff2d95",
    badgeTextColor: "#ffffff",
  },
  announcement: {
    align: "left",
    backgroundKind: "gradient",
    gradientId: "ocean",
    font: "condensed",
    weight: 800,
    textColor: "#ffffff",
    vertical: "top",
    shadow: false,
    badgeColor: "#ffd60a",
    badgeTextColor: "#1c1c1e",
  },
  quote: {
    align: "center",
    backgroundKind: "gradient",
    gradientId: "graphite",
    font: "serif",
    weight: 500,
    textColor: "#f5f5f7",
    vertical: "middle",
    shadow: false,
    badgeColor: "#f5f5f7",
    badgeTextColor: "#1c1c1e",
  },
};
