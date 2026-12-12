export type GifTiming = "delay" | "fps";
export type GifFit = "contain" | "cover" | "stretch";
export type GifPaletteMode = "global" | "frame";

export interface GifSettings {
  readonly background: string;
  readonly colors: number;
  readonly delay: number;
  readonly dither: boolean;
  readonly fit: GifFit;
  readonly fps: number;
  readonly height: number;
  readonly lossy: number;
  readonly optimize: boolean;
  readonly paletteMode: GifPaletteMode;
  readonly playCount: number;
  readonly timing: GifTiming;
  readonly transparent: boolean;
  readonly width: number;
}

export const defaultGifSettings: GifSettings = {
  background: "#ffffff",
  colors: 256,
  delay: 500,
  dither: true,
  fit: "contain",
  fps: 10,
  height: 480,
  lossy: 0,
  optimize: false,
  paletteMode: "global",
  playCount: 0,
  timing: "delay",
  transparent: false,
  width: 480,
};
