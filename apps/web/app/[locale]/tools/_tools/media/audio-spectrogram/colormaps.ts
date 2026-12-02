export const colormaps = ["viridis", "magma", "inferno", "grayscale", "ocean"] as const;
export type Colormap = (typeof colormaps)[number];

type Rgb = readonly [number, number, number];

const colormapStops: Readonly<Record<Colormap, readonly Rgb[]>> = {
  grayscale: [
    [0, 0, 0],
    [255, 255, 255],
  ],
  inferno: [
    [0, 0, 4],
    [40, 11, 84],
    [101, 21, 110],
    [159, 42, 99],
    [212, 72, 66],
    [245, 125, 21],
    [250, 193, 39],
    [252, 255, 164],
  ],
  magma: [
    [0, 0, 4],
    [28, 16, 68],
    [79, 18, 123],
    [129, 37, 129],
    [181, 54, 122],
    [229, 80, 100],
    [251, 135, 97],
    [254, 194, 135],
    [252, 253, 191],
  ],
  ocean: [
    [2, 6, 23],
    [12, 45, 92],
    [10, 110, 170],
    [60, 180, 210],
    [200, 240, 250],
  ],
  viridis: [
    [68, 1, 84],
    [72, 40, 120],
    [62, 74, 137],
    [49, 104, 142],
    [38, 130, 142],
    [31, 158, 137],
    [53, 183, 121],
    [109, 205, 89],
    [180, 222, 44],
    [253, 231, 37],
  ],
};

/** The color at `position` (0 to 1) along a colormap, blended between its stops. */
export function sampleColormap(colormap: Colormap, position: number): Rgb {
  const stops = colormapStops[colormap];
  const scaled = Math.min(1, Math.max(0, position)) * (stops.length - 1);
  const index = Math.min(stops.length - 2, Math.floor(scaled));
  const fraction = scaled - index;
  const from = stops[index] ?? [0, 0, 0];
  const to = stops[index + 1] ?? from;
  return [
    Math.round(from[0] + (to[0] - from[0]) * fraction),
    Math.round(from[1] + (to[1] - from[1]) * fraction),
    Math.round(from[2] + (to[2] - from[2]) * fraction),
  ];
}

/** A 256-entry lookup table of a colormap, for coloring many pixels quickly. */
export function createColormapTable(colormap: Colormap) {
  const table = new Uint8ClampedArray(256 * 3);
  for (let index = 0; index < 256; index += 1) {
    const [red, green, blue] = sampleColormap(colormap, index / 255);
    table[index * 3] = red;
    table[index * 3 + 1] = green;
    table[index * 3 + 2] = blue;
  }
  return table;
}
