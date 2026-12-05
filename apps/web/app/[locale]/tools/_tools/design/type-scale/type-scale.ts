import { roundTo } from "../shared/color";
import { formatFluidClamp, type FluidUnit } from "../shared/fluid-size";

export const goldenRatio = (1 + Math.sqrt(5)) / 2;

export const scaleRatios = [
  { id: "minor-second", value: 1.067 },
  { id: "major-second", value: 1.125 },
  { id: "minor-third", value: 1.2 },
  { id: "major-third", value: 1.25 },
  { id: "perfect-fourth", value: 1.333 },
  { id: "augmented-fourth", value: roundTo(Math.SQRT2, 3) },
  { id: "perfect-fifth", value: 1.5 },
  { id: "golden-ratio", value: 1.618 },
  { id: "major-sixth", value: 1.667 },
  { id: "minor-seventh", value: 1.778 },
  { id: "major-seventh", value: 1.875 },
  { id: "octave", value: 2 },
] as const;

export type ScaleRatioId = (typeof scaleRatios)[number]["id"];

/** Tailwind-style names: `base`, then `lg`, `xl`, `2xl`… up and `sm`, `xs`, `2xs`… down. */
export function getStepName(step: number) {
  if (step === 0) return "base";
  if (step === 1) return "lg";
  if (step === 2) return "xl";
  if (step > 2) return `${String(step - 1)}xl`;
  if (step === -1) return "sm";
  if (step === -2) return "xs";
  return `${String(-step - 1)}xs`;
}

/** A line height that tightens as text grows: about 1.6 for body text, 1.1 for display sizes. */
export function suggestLineHeight(sizePx: number) {
  const value = 1.6 - Math.log2(Math.max(1, sizePx) / 16) * 0.15;
  return roundTo(Math.min(1.7, Math.max(1.1, value)), 2);
}

export interface TypeScaleInput {
  baseSize: number;
  ratio: number;
  stepsDown: number;
  stepsUp: number;
}

export interface TypeScaleStep {
  lineHeight: number;
  name: string;
  size: number;
  step: number;
}

/** The scale from largest to smallest, each step `ratio` times the one below. */
export function createTypeScale({ baseSize, ratio, stepsDown, stepsUp }: TypeScaleInput) {
  const steps: TypeScaleStep[] = [];
  for (let step = Math.round(stepsUp); step >= -Math.round(stepsDown); step -= 1) {
    const size = baseSize * ratio ** step;
    steps.push({ step, name: getStepName(step), size, lineHeight: suggestLineHeight(size) });
  }
  return steps;
}

export interface TypeScaleOutputOptions {
  /** When set, each size scales from this scale at `minViewport` to the main scale at `maxViewport`. */
  fluid?: { maxViewport: number; minScale: readonly TypeScaleStep[]; minViewport: number };
  rootSize: number;
  unit: FluidUnit;
}

/** The CSS value for a step: a length, or a `clamp()` when fluid. */
export function formatStepSize(step: TypeScaleStep, options: TypeScaleOutputOptions) {
  const minimum = options.fluid?.minScale.find(function isSameStep(candidate) {
    return candidate.step === step.step;
  });
  if (options.fluid && minimum) {
    return formatFluidClamp({
      minSize: minimum.size,
      maxSize: step.size,
      minViewport: options.fluid.minViewport,
      maxViewport: options.fluid.maxViewport,
      rootSize: options.rootSize,
      unit: options.unit,
    });
  }
  const value = options.unit === "rem" ? step.size / options.rootSize : step.size;
  return `${String(roundTo(value, 4))}${options.unit}`;
}

export function formatTypeScaleCss(
  steps: readonly TypeScaleStep[],
  options: TypeScaleOutputOptions,
) {
  const lines = steps.flatMap(function formatStep(step) {
    return [
      `  --font-size-${step.name}: ${formatStepSize(step, options)};`,
      `  --line-height-${step.name}: ${String(step.lineHeight)};`,
    ];
  });
  return `:root {\n${lines.join("\n")}\n}`;
}

export function formatTypeScaleTailwindTheme(
  steps: readonly TypeScaleStep[],
  options: TypeScaleOutputOptions,
) {
  const lines = steps.flatMap(function formatStep(step) {
    return [
      `  --text-${step.name}: ${formatStepSize(step, options)};`,
      `  --text-${step.name}--line-height: ${String(step.lineHeight)};`,
    ];
  });
  return `@theme {\n${lines.join("\n")}\n}`;
}

export function formatTypeScaleTailwindConfig(
  steps: readonly TypeScaleStep[],
  options: TypeScaleOutputOptions,
) {
  const lines = steps.map(function formatStep(step) {
    const key = /^[a-z]+$/.test(step.name) ? step.name : JSON.stringify(step.name);
    return `        ${key}: ["${formatStepSize(step, options)}", { lineHeight: "${String(step.lineHeight)}" }],`;
  });
  return `export default {\n  theme: {\n    extend: {\n      fontSize: {\n${lines.join("\n")}\n      },\n    },\n  },\n};`;
}

/** A size split by the golden ratio, and its neighbors one ratio up and down. */
export function splitGoldenRatio(size: number) {
  const major = size / goldenRatio;
  return {
    larger: size * goldenRatio,
    major,
    minor: size - major,
    sequence: [-3, -2, -1, 0, 1, 2, 3].map(function createTerm(power) {
      return { power, value: size * goldenRatio ** power };
    }),
  };
}
