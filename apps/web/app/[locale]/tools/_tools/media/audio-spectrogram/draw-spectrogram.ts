import type { Colormap } from "./colormaps";
import type { Spectrogram } from "./spectrogram-analysis";
import type { FrequencyScale } from "./spectrogram-scale";

import { createColormapTable } from "./colormaps";
import { frequencyToPosition, positionToFrequency } from "./spectrogram-scale";

export interface SpectrogramView {
  colormap: Colormap;
  maximumDecibels: number;
  minimumDecibels: number;
  scale: FrequencyScale;
  showPitch: boolean;
}

export const spectrogramHeight = 512;

/** For each display row, top first, the range of frequency bins it covers. */
function createRowBins(binCount: number, nyquist: number, scale: FrequencyScale, height: number) {
  const binHertz = nyquist / (binCount - 1);
  return Array.from({ length: height }, function binsForRow(_, row) {
    const top = positionToFrequency(1 - row / height, nyquist, scale);
    const bottom = positionToFrequency(1 - (row + 1) / height, nyquist, scale);
    const first = Math.max(0, Math.min(binCount - 1, Math.round(bottom / binHertz)));
    const last = Math.max(first, Math.min(binCount - 1, Math.round(top / binHertz)));
    return [first, last] as const;
  });
}

/** Paints a spectrogram onto a canvas one pixel per column, with the pitch track over it. */
export function drawSpectrogram(
  canvas: HTMLCanvasElement,
  spectrogram: Spectrogram,
  view: SpectrogramView,
) {
  const width = spectrogram.columnCount;
  const height = spectrogramHeight;
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) return;
  const image = context.createImageData(width, height);
  const table = createColormapTable(view.colormap);
  const nyquist = spectrogram.sampleRate / 2;
  const rowBins = createRowBins(spectrogram.binCount, nyquist, view.scale, height);
  const range = Math.max(1, view.maximumDecibels - view.minimumDecibels);
  for (let column = 0; column < width; column += 1) {
    const offset = column * spectrogram.binCount;
    for (let row = 0; row < height; row += 1) {
      const [first, last] = rowBins[row] ?? [0, 0];
      let level = -Infinity;
      for (let bin = first; bin <= last; bin += 1) {
        level = Math.max(level, spectrogram.decibels[offset + bin] ?? -Infinity);
      }
      const index = Math.round(
        Math.min(1, Math.max(0, (level - view.minimumDecibels) / range)) * 255,
      );
      const pixel = (row * width + column) * 4;
      image.data[pixel] = table[index * 3] ?? 0;
      image.data[pixel + 1] = table[index * 3 + 1] ?? 0;
      image.data[pixel + 2] = table[index * 3 + 2] ?? 0;
      image.data[pixel + 3] = 255;
    }
  }
  context.putImageData(image, 0, 0);
  if (!view.showPitch) return;
  context.fillStyle = "white";
  for (let column = 0; column < width; column += 1) {
    const pitch = spectrogram.pitches[column] ?? 0;
    if (pitch <= 0) continue;
    const y = (1 - frequencyToPosition(pitch, nyquist, view.scale)) * height;
    context.fillRect(column, y - 1, Math.max(1, width / 600), 3);
  }
}
