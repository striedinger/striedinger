import {
  formatHex,
  mixColors,
  oklchToRgbInGamut,
  parseColor,
  rgbToOklch,
  type Rgba,
} from "../shared/color";

export const gradientTypes = ["linear", "radial", "conic"] as const;
export type GradientType = (typeof gradientTypes)[number];

const interpolationSpaces = ["srgb", "oklab", "oklch"] as const;
export type InterpolationSpace = (typeof interpolationSpaces)[number];

export const hueMethods = ["shorter", "longer", "increasing", "decreasing"] as const;
export type HueMethod = (typeof hueMethods)[number];

export const radialShapes = ["ellipse", "circle"] as const;
export type RadialShape = (typeof radialShapes)[number];

export const radialExtents = [
  "farthest-corner",
  "farthest-side",
  "closest-corner",
  "closest-side",
] as const;
export type RadialExtent = (typeof radialExtents)[number];

export interface GradientStop {
  /** Any CSS color, usually hex. */
  color: string;
  id: string;
  /** Percent along the gradient line, ring, or turn. */
  position: number;
}

export interface Gradient {
  angle: number;
  centerX: number;
  centerY: number;
  extent: RadialExtent;
  hueMethod: HueMethod;
  repeating: boolean;
  shape: RadialShape;
  space: InterpolationSpace;
  stops: readonly GradientStop[];
  type: GradientType;
}

/** Stops in order, with each position at least the one before, as CSS resolves them. */
export function sortStops(stops: readonly GradientStop[]) {
  let previous = Number.NEGATIVE_INFINITY;
  return stops
    .toSorted(function byPosition(first, second) {
      return first.position - second.position;
    })
    .map(function fixPosition(stop) {
      previous = Math.max(previous, stop.position);
      return { id: stop.id, color: stop.color, position: previous };
    });
}

function formatNumber(value: number) {
  return String(Math.round(value * 100) / 100);
}

function describeInterpolation(gradient: Gradient) {
  if (gradient.space === "srgb") return "";
  if (gradient.space === "oklch" && gradient.hueMethod !== "shorter") {
    return `in oklch ${gradient.hueMethod} hue`;
  }
  return `in ${gradient.space}`;
}

function describeGeometry(gradient: Gradient) {
  const center = `at ${formatNumber(gradient.centerX)}% ${formatNumber(gradient.centerY)}%`;
  switch (gradient.type) {
    case "linear":
      return `${formatNumber(gradient.angle)}deg`;
    case "radial":
      return `${gradient.shape} ${gradient.extent} ${center}`;
    case "conic":
      return `from ${formatNumber(gradient.angle)}deg ${center}`;
  }
}

/**
 * The gradient as a CSS image. Without `withColorSpace` it leaves out the interpolation method
 * for browsers that do not support it.
 */
export function formatGradient(gradient: Gradient, withColorSpace = true) {
  const name = `${gradient.repeating ? "repeating-" : ""}${gradient.type}-gradient`;
  const prelude = [
    describeGeometry(gradient),
    withColorSpace ? describeInterpolation(gradient) : "",
  ]
    .filter(Boolean)
    .join(" ");
  const stops = sortStops(gradient.stops).map(function formatStop(stop) {
    return `${stop.color} ${formatNumber(stop.position)}%`;
  });
  return `${name}(${[prelude, ...stops].join(", ")})`;
}

/** CSS declarations with a fallback line for browsers without color-space interpolation. */
export function formatGradientCss(gradient: Gradient) {
  const modern = formatGradient(gradient);
  const legacy = formatGradient(gradient, false);
  return modern === legacy
    ? `background: ${modern};`
    : `background: ${legacy};\nbackground: ${modern};`;
}

/** A Tailwind arbitrary background class for the gradient. */
export function formatGradientTailwind(gradient: Gradient) {
  return `bg-[${formatGradient(gradient).replaceAll(", ", ",").replaceAll(" ", "_")}]`;
}

function interpolateHue(from: number, to: number, amount: number, method: HueMethod) {
  let difference = to - from;
  switch (method) {
    case "shorter":
      if (difference > 180) difference -= 360;
      else if (difference < -180) difference += 360;
      break;
    case "longer":
      if (difference > 0 && difference < 180) difference -= 360;
      else if (difference > -180 && difference <= 0) difference += 360;
      break;
    case "increasing":
      if (difference < 0) difference += 360;
      break;
    case "decreasing":
      if (difference > 0) difference -= 360;
      break;
  }
  return from + difference * amount;
}

/** Interpolates two colors the way the gradient's color space and hue method do. */
export function interpolateColor(
  from: Rgba,
  to: Rgba,
  amount: number,
  space: InterpolationSpace,
  hueMethod: HueMethod,
): Rgba {
  if (space !== "oklch") return mixColors(from, to, amount, space);
  const start = rgbToOklch(from);
  const end = rgbToOklch(to);
  const startHue = start.c < 1e-4 ? end.h : start.h;
  const endHue = end.c < 1e-4 ? startHue : end.h;
  return oklchToRgbInGamut({
    l: start.l + (end.l - start.l) * amount,
    c: start.c + (end.c - start.c) * amount,
    h: interpolateHue(startHue, endHue, amount, hueMethod),
    alpha: start.alpha + (end.alpha - start.alpha) * amount,
  });
}

interface PositionedColor {
  color: Rgba;
  offset: number;
}

const transparent: Rgba = { r: 0, g: 0, b: 0, alpha: 0 };

function repeatStops(stops: readonly PositionedColor[]) {
  const first = stops[0];
  const last = stops.at(-1);
  if (!first || !last) return stops;
  const period = last.offset - first.offset;
  if (period <= 1e-6) return stops;
  const firstCycle = Math.floor(-first.offset / period) - 1;
  const lastCycle = Math.ceil((1 - first.offset) / period) + 1;
  const repeated: PositionedColor[] = [];
  for (let cycle = firstCycle; cycle <= lastCycle; cycle += 1) {
    for (const stop of stops) repeated.push({ ...stop, offset: stop.offset + cycle * period });
  }
  return repeated;
}

/**
 * Canvas color stops from 0 to 1 that reproduce the CSS gradient: repeating stops are unrolled,
 * stops outside the line are clipped, and each segment gets intermediate stops when it
 * interpolates in OKLab or OKLCH, which canvas cannot do itself.
 */
export function createCanvasStops(gradient: Gradient, subdivisions = 16) {
  const positioned = sortStops(gradient.stops).map(function toPositioned(stop) {
    return { color: parseColor(stop.color) ?? transparent, offset: stop.position / 100 };
  });
  const first = positioned[0];
  const last = positioned.at(-1);
  if (!first || !last) return [];
  const sequence = gradient.repeating
    ? repeatStops(positioned)
    : [
        { ...first, offset: Math.min(0, first.offset) },
        ...positioned,
        { ...last, offset: Math.max(1, last.offset) },
      ];
  const steps = gradient.space === "srgb" ? 1 : subdivisions;
  const output: { color: string; offset: number }[] = [];
  for (let index = 1; index < sequence.length; index += 1) {
    const from = sequence[index - 1];
    const to = sequence[index];
    if (!from || !to || to.offset <= from.offset) continue;
    const start = Math.max(0, from.offset);
    const end = Math.min(1, to.offset);
    if (start > end) continue;
    for (let step = 0; step <= steps; step += 1) {
      const offset = start + ((end - start) * step) / steps;
      const amount = (offset - from.offset) / (to.offset - from.offset);
      output.push({
        offset,
        color: formatHex(
          interpolateColor(from.color, to.color, amount, gradient.space, gradient.hueMethod),
        ),
      });
    }
  }
  return output;
}

/** Where a linear gradient's line starts and ends in a box, following the CSS angle rules. */
export function getLinearGradientLine(angle: number, width: number, height: number) {
  const radians = (angle * Math.PI) / 180;
  const directionX = Math.sin(radians);
  const directionY = -Math.cos(radians);
  const halfLength = (Math.abs(width * directionX) + Math.abs(height * directionY)) / 2;
  const centerX = width / 2;
  const centerY = height / 2;
  return {
    x0: centerX - directionX * halfLength,
    y0: centerY - directionY * halfLength,
    x1: centerX + directionX * halfLength,
    y1: centerY + directionY * halfLength,
  };
}

/** The radii of a radial gradient's ending shape in a box. */
export function getRadialGradientRadii(
  gradient: Pick<Gradient, "centerX" | "centerY" | "extent" | "shape">,
  width: number,
  height: number,
) {
  const x = (gradient.centerX / 100) * width;
  const y = (gradient.centerY / 100) * height;
  const horizontal = [x, width - x];
  const vertical = [y, height - y];
  const isFarthest = gradient.extent.startsWith("farthest");
  const isCorner = gradient.extent.endsWith("corner");
  const pickX = isFarthest ? Math.max(...horizontal) : Math.min(...horizontal);
  const pickY = isFarthest ? Math.max(...vertical) : Math.min(...vertical);
  if (gradient.shape === "circle") {
    if (isCorner) {
      const corners = horizontal.flatMap(function cornerDistances(dx) {
        return vertical.map(function distance(dy) {
          return Math.hypot(dx, dy);
        });
      });
      const radius = isFarthest ? Math.max(...corners) : Math.min(...corners);
      return { radiusX: radius, radiusY: radius };
    }
    const radius = isFarthest ? Math.max(pickX, pickY) : Math.min(pickX, pickY);
    return { radiusX: radius, radiusY: radius };
  }
  const scale = isCorner ? Math.SQRT2 : 1;
  return { radiusX: pickX * scale, radiusY: pickY * scale };
}

function createStop(id: string, color: string, position: number): GradientStop {
  return { id, color, position };
}

const basePreset: Omit<Gradient, "stops"> = {
  type: "linear",
  angle: 135,
  centerX: 50,
  centerY: 50,
  extent: "farthest-corner",
  shape: "ellipse",
  space: "oklab",
  hueMethod: "shorter",
  repeating: false,
};

export const gradientPresets = [
  {
    id: "sunset",
    gradient: {
      ...basePreset,
      stops: [createStop("a", "#ff5f6d", 0), createStop("b", "#ffc371", 100)],
    },
  },
  {
    id: "ocean",
    gradient: {
      ...basePreset,
      angle: 180,
      stops: [createStop("a", "#2193b0", 0), createStop("b", "#6dd5ed", 100)],
    },
  },
  {
    id: "aurora",
    gradient: {
      ...basePreset,
      angle: 120,
      stops: [
        createStop("a", "#00c9a7", 0),
        createStop("b", "#845ec2", 55),
        createStop("c", "#ff6f91", 100),
      ],
    },
  },
  {
    id: "peach",
    gradient: {
      ...basePreset,
      type: "radial",
      centerY: 20,
      stops: [createStop("a", "#ffecd2", 0), createStop("b", "#fcb69f", 100)],
    },
  },
  {
    id: "forest",
    gradient: {
      ...basePreset,
      angle: 160,
      stops: [createStop("a", "#134e5e", 0), createStop("b", "#71b280", 100)],
    },
  },
  {
    id: "candy",
    gradient: {
      ...basePreset,
      type: "conic",
      angle: 0,
      stops: [
        createStop("a", "#f9a8d4", 0),
        createStop("b", "#a5b4fc", 50),
        createStop("c", "#f9a8d4", 100),
      ],
    },
  },
  {
    id: "midnight",
    gradient: {
      ...basePreset,
      type: "radial",
      shape: "circle",
      centerX: 30,
      centerY: 30,
      stops: [createStop("a", "#3a3f8f", 0), createStop("b", "#0b0d21", 70)],
    },
  },
  {
    id: "rainbow",
    gradient: {
      ...basePreset,
      angle: 90,
      space: "oklch",
      hueMethod: "longer",
      stops: [createStop("a", "#ff3b30", 0), createStop("b", "#ff3b30", 100)],
    },
  },
  {
    id: "stripes",
    gradient: {
      ...basePreset,
      angle: 45,
      space: "srgb",
      repeating: true,
      stops: [
        createStop("a", "#ffcc00", 0),
        createStop("b", "#ffcc00", 5),
        createStop("c", "#1c1c1e", 5),
        createStop("d", "#1c1c1e", 10),
      ],
    },
  },
] as const satisfies readonly { gradient: Gradient; id: string }[];

export type GradientPresetId = (typeof gradientPresets)[number]["id"];
