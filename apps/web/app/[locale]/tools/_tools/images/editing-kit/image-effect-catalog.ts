import {
  applyBlur,
  applyColorAdjustments,
  applyColorize,
  applyDuotone,
  applyEdgeDetection,
  applyEmboss,
  applyFade,
  applyGamma,
  applyGrain,
  applyGrayscale,
  applyHalftone,
  applyHueShift,
  applyInvert,
  applyPixelate,
  applyPosterize,
  applySepia,
  applySharpen,
  applySketch,
  applySolarize,
  applyThreshold,
  applyVignette,
  mixWithOriginal,
  neutralColorAdjustments,
  parseHexColor,
  type ColorAdjustments,
  type PixelImage,
} from "./pixel-ops";

export const imageEffectIds = [
  "noir",
  "warm",
  "cool",
  "matte",
  "fade",
  "vivid",
  "grayscale",
  "sepia",
  "invert",
  "duotone",
  "colorize",
  "hue-shift",
  "posterize",
  "threshold",
  "solarize",
  "gamma",
  "blur",
  "sharpen",
  "vignette",
  "grain",
  "emboss",
  "edges",
  "sketch",
  "halftone",
  "pixelate",
  "pixel-art",
] as const;

export type ImageEffectId = (typeof imageEffectIds)[number];

const effectParamIds = [
  "intensity",
  "amount",
  "radius",
  "levels",
  "cutoff",
  "threshold",
  "gamma",
  "degrees",
  "strength",
  "dotSize",
  "angle",
  "pixelSize",
  "colors",
  "invert",
  "darkColor",
  "lightColor",
  "color",
  "inkColor",
  "paperColor",
] as const;

export type EffectParamId = (typeof effectParamIds)[number];

export type EffectParamSpec =
  | {
      readonly defaultValue: number;
      readonly id: EffectParamId;
      readonly kind: "range";
      readonly max: number;
      readonly min: number;
      readonly scalesWithImage?: boolean;
      readonly step: number;
      readonly unit?: "%" | "°" | "px";
    }
  | { readonly defaultValue: boolean; readonly id: EffectParamId; readonly kind: "toggle" }
  | { readonly defaultValue: string; readonly id: EffectParamId; readonly kind: "color" };

export type EffectValues = Readonly<Partial<Record<EffectParamId, number | string | boolean>>>;

interface ImageEffectDefinition {
  readonly apply: <InputImage extends PixelImage>(
    image: Readonly<InputImage>,
    values: EffectReader,
  ) => void;
  readonly blendable: boolean;
  readonly params: readonly EffectParamSpec[];
}

interface EffectReader {
  readonly color: (id: EffectParamId) => string;
  readonly flag: (id: EffectParamId) => boolean;
  readonly length: (id: EffectParamId) => number;
  readonly number: (id: EffectParamId) => number;
}

function filmLook(
  adjustments: Partial<ColorAdjustments>,
  extra?: <InputImage extends PixelImage>(image: Readonly<InputImage>) => void,
) {
  return {
    blendable: true,
    params: [],
    apply<ImageType extends PixelImage>(image: Readonly<ImageType>) {
      applyColorAdjustments(image, { ...neutralColorAdjustments, ...adjustments });
      extra?.(image);
    },
  } satisfies ImageEffectDefinition;
}

const intensityParam: EffectParamSpec = {
  id: "intensity",
  kind: "range",
  min: 0,
  max: 100,
  step: 1,
  defaultValue: 100,
  unit: "%",
};

const imageEffects: Readonly<Record<ImageEffectId, ImageEffectDefinition>> = {
  noir: filmLook({ contrast: 35, brightness: -4, shadows: -10 }, function finishNoir<
    ImageType extends PixelImage,
  >(image: Readonly<ImageType>) {
    applyGrayscale(image);
    applyVignette(image, 30);
  }),
  warm: filmLook({ warmth: 32, saturation: 8, tint: 4 }),
  cool: filmLook({ warmth: -30, tint: -4, saturation: -4 }),
  matte: filmLook({ contrast: -12, saturation: -12 }, function finishMatte<
    ImageType extends PixelImage,
  >(image: Readonly<ImageType>) {
    applyFade(image, 30);
  }),
  fade: filmLook({ saturation: -30, highlights: -10 }, function finishFade<
    ImageType extends PixelImage,
  >(image: Readonly<ImageType>) {
    applyFade(image, 45);
  }),
  vivid: filmLook({ saturation: 30, vibrance: 25, contrast: 14 }),
  grayscale: { blendable: true, params: [], apply: applyGrayscale },
  sepia: { blendable: true, params: [], apply: applySepia },
  invert: { blendable: true, params: [], apply: applyInvert },
  duotone: {
    blendable: true,
    params: [
      { id: "darkColor", kind: "color", defaultValue: "#1d1b6b" },
      { id: "lightColor", kind: "color", defaultValue: "#ff8a65" },
    ],
    apply(image, values) {
      applyDuotone(
        image,
        parseHexColor(values.color("darkColor")),
        parseHexColor(values.color("lightColor")),
      );
    },
  },
  colorize: {
    blendable: true,
    params: [{ id: "color", kind: "color", defaultValue: "#0a84ff" }],
    apply(image, values) {
      applyColorize(image, parseHexColor(values.color("color")));
    },
  },
  "hue-shift": {
    blendable: true,
    params: [
      {
        id: "degrees",
        kind: "range",
        min: -180,
        max: 180,
        step: 1,
        defaultValue: 90,
        unit: "°",
      },
    ],
    apply(image, values) {
      applyHueShift(image, values.number("degrees"));
    },
  },
  posterize: {
    blendable: true,
    params: [{ id: "levels", kind: "range", min: 2, max: 16, step: 1, defaultValue: 4 }],
    apply(image, values) {
      applyPosterize(image, values.number("levels"));
    },
  },
  threshold: {
    blendable: true,
    params: [{ id: "cutoff", kind: "range", min: 1, max: 254, step: 1, defaultValue: 128 }],
    apply(image, values) {
      applyThreshold(image, values.number("cutoff"));
    },
  },
  solarize: {
    blendable: true,
    params: [{ id: "threshold", kind: "range", min: 0, max: 255, step: 1, defaultValue: 128 }],
    apply(image, values) {
      applySolarize(image, values.number("threshold"));
    },
  },
  gamma: {
    blendable: false,
    params: [{ id: "gamma", kind: "range", min: 0.2, max: 3, step: 0.05, defaultValue: 1.4 }],
    apply(image, values) {
      applyGamma(image, values.number("gamma"));
    },
  },
  blur: {
    blendable: false,
    params: [
      {
        id: "radius",
        kind: "range",
        min: 1,
        max: 60,
        step: 1,
        defaultValue: 6,
        unit: "px",
        scalesWithImage: true,
      },
    ],
    apply(image, values) {
      applyBlur(image, values.length("radius"));
    },
  },
  sharpen: {
    blendable: false,
    params: [
      { id: "amount", kind: "range", min: 0, max: 300, step: 5, defaultValue: 80, unit: "%" },
    ],
    apply(image, values) {
      applySharpen(image, values.number("amount") / 100);
    },
  },
  vignette: {
    blendable: false,
    params: [
      { id: "amount", kind: "range", min: -100, max: 100, step: 1, defaultValue: 50, unit: "%" },
    ],
    apply(image, values) {
      applyVignette(image, values.number("amount"));
    },
  },
  grain: {
    blendable: false,
    params: [
      { id: "amount", kind: "range", min: 0, max: 100, step: 1, defaultValue: 35, unit: "%" },
    ],
    apply(image, values) {
      applyGrain(image, values.number("amount"));
    },
  },
  emboss: {
    blendable: true,
    params: [{ id: "strength", kind: "range", min: 0.2, max: 3, step: 0.1, defaultValue: 1 }],
    apply(image, values) {
      applyEmboss(image, values.number("strength"));
    },
  },
  edges: {
    blendable: true,
    params: [
      { id: "strength", kind: "range", min: 0.2, max: 4, step: 0.1, defaultValue: 1.5 },
      { id: "invert", kind: "toggle", defaultValue: false },
    ],
    apply(image, values) {
      applyEdgeDetection(image, values.number("strength"), values.flag("invert"));
    },
  },
  sketch: {
    blendable: true,
    params: [
      {
        id: "radius",
        kind: "range",
        min: 1,
        max: 40,
        step: 1,
        defaultValue: 8,
        unit: "px",
        scalesWithImage: true,
      },
    ],
    apply(image, values) {
      applySketch(image, values.length("radius"));
    },
  },
  halftone: {
    blendable: true,
    params: [
      {
        id: "dotSize",
        kind: "range",
        min: 3,
        max: 60,
        step: 1,
        defaultValue: 10,
        unit: "px",
        scalesWithImage: true,
      },
      { id: "angle", kind: "range", min: 0, max: 90, step: 1, defaultValue: 45, unit: "°" },
      { id: "inkColor", kind: "color", defaultValue: "#111111" },
      { id: "paperColor", kind: "color", defaultValue: "#f8f4ea" },
    ],
    apply(image, values) {
      applyHalftone(
        image,
        values.length("dotSize"),
        values.number("angle"),
        parseHexColor(values.color("inkColor")),
        parseHexColor(values.color("paperColor")),
      );
    },
  },
  pixelate: {
    blendable: false,
    params: [
      {
        id: "pixelSize",
        kind: "range",
        min: 2,
        max: 120,
        step: 1,
        defaultValue: 16,
        unit: "px",
        scalesWithImage: true,
      },
    ],
    apply(image, values) {
      applyPixelate(image, values.length("pixelSize"));
    },
  },
  "pixel-art": {
    blendable: false,
    params: [
      {
        id: "pixelSize",
        kind: "range",
        min: 2,
        max: 64,
        step: 1,
        defaultValue: 12,
        unit: "px",
        scalesWithImage: true,
      },
      { id: "colors", kind: "range", min: 2, max: 16, step: 1, defaultValue: 6 },
    ],
    apply(image, values) {
      applyPixelate(image, values.length("pixelSize"));
      applyPosterize(image, values.number("colors"));
    },
  },
};

export function getEffectParams(effect: ImageEffectId): readonly EffectParamSpec[] {
  const definition = imageEffects[effect];
  return definition.blendable ? [...definition.params, intensityParam] : definition.params;
}

export function getDefaultEffectValues(effect: ImageEffectId): EffectValues {
  return Object.fromEntries(
    getEffectParams(effect).map(function readDefault(param) {
      return [param.id, param.defaultValue];
    }),
  );
}

export function applyImageEffect<ImageType extends PixelImage>(
  image: Readonly<ImageType>,
  effect: ImageEffectId,
  values: EffectValues,
  scale = 1,
) {
  const params = getEffectParams(effect);
  function readParam(id: EffectParamId) {
    const spec = params.find(function matchesId(param) {
      return param.id === id;
    });
    return values[id] ?? spec?.defaultValue;
  }
  const reader: EffectReader = {
    number(id) {
      const value = readParam(id);
      return typeof value === "number" ? value : 0;
    },
    length(id) {
      const value = readParam(id);
      return typeof value === "number" ? Math.max(1, value * scale) : 1;
    },
    flag(id) {
      return readParam(id) === true;
    },
    color(id) {
      const value = readParam(id);
      return typeof value === "string" ? value : "#000000";
    },
  };
  const definition = imageEffects[effect];
  const intensity = definition.blendable ? reader.number("intensity") / 100 : 1;
  if (intensity <= 0) return;
  const original = intensity < 1 ? Uint8ClampedArray.from(image.data) : undefined;
  definition.apply(image, reader);
  if (original) mixWithOriginal(image, original, intensity);
}
