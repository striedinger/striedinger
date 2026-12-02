export type GifTiming = "delay" | "fps";
export type GifFit = "contain" | "cover" | "stretch";
export type GifPaletteMode = "global" | "frame";

export interface GifSettings {
  background: string;
  colors: number;
  delay: number;
  dither: boolean;
  fit: GifFit;
  fps: number;
  height: number;
  lossy: number;
  optimize: boolean;
  paletteMode: GifPaletteMode;
  /** How many times the animation plays; 0 loops forever. */
  playCount: number;
  timing: GifTiming;
  transparent: boolean;
  width: number;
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
