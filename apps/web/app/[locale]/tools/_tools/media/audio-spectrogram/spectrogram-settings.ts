import type { Colormap } from "./colormaps";
import type { FrequencyScale } from "./spectrogram-scale";

export interface SpectrogramSettings {
  colormap: Colormap;
  minimumDecibels: number;
  referencePitch: number;
  scale: FrequencyScale;
  showPitch: boolean;
  windowSize: number;
}

export const windowSizes = [512, 1024, 2048, 4096, 8192] as const;

export const defaultSpectrogramSettings: SpectrogramSettings = {
  colormap: "magma",
  minimumDecibels: -100,
  referencePitch: 440,
  scale: "logarithmic",
  showPitch: true,
  windowSize: 2048,
};
