import {
  apcaContrast,
  contrastRatio,
  oklchToRgbInGamut,
  rgbToOklch,
  type Rgba,
} from "../shared/color";

const wcagCriteria = [
  { id: "normal-aa", minimum: 4.5 },
  { id: "normal-aaa", minimum: 7 },
  { id: "large-aa", minimum: 3 },
  { id: "large-aaa", minimum: 4.5 },
  { id: "ui-aa", minimum: 3 },
] as const;

export type WcagCriterionId = (typeof wcagCriteria)[number]["id"];

export type ApcaLevel =
  | "body-preferred"
  | "body"
  | "large"
  | "headline"
  | "non-text"
  | "minimum"
  | "fail";

/** What an APCA Lc magnitude is enough for, following the APCA bronze simple guidance. */
export function getApcaLevel(lc: number): ApcaLevel {
  const magnitude = Math.abs(lc);
  if (magnitude >= 90) return "body-preferred";
  if (magnitude >= 75) return "body";
  if (magnitude >= 60) return "large";
  if (magnitude >= 45) return "headline";
  if (magnitude >= 30) return "non-text";
  if (magnitude >= 15) return "minimum";
  return "fail";
}

export function measureContrast(text: Rgba, background: Rgba) {
  const ratio = contrastRatio(text, background);
  return {
    ratio,
    apca: apcaContrast(text, background),
    criteria: wcagCriteria.map(function checkCriterion(criterion) {
      return { id: criterion.id, minimum: criterion.minimum, passes: ratio >= criterion.minimum };
    }),
  };
}

/** Formats a ratio like WebAIM, truncating so a ratio never reads as passing when it is not. */
export function formatRatio(ratio: number) {
  return `${String(Math.floor(ratio * 100) / 100)}:1`;
}

export type AdjustedColor = "text" | "background";

/**
 * The color closest to `adjusted` in OKLCH lightness, at the same hue and chroma where sRGB
 * allows, that reaches `target` against the other color. `undefined` when neither lighter nor
 * darker reaches it.
 */
export function suggestPassingColor(
  text: Rgba,
  background: Rgba,
  adjusted: AdjustedColor,
  target: number,
) {
  const source = adjusted === "text" ? text : background;
  function ratioFor(candidate: Rgba) {
    return adjusted === "text"
      ? contrastRatio(candidate, background)
      : contrastRatio(text, candidate);
  }
  if (ratioFor(source) >= target) return source;
  const origin = rgbToOklch(source);
  function colorAt(lightness: number) {
    return oklchToRgbInGamut({ ...origin, l: lightness });
  }
  let best: { color: Rgba; distance: number } | undefined;
  for (const end of [0, 1]) {
    if (ratioFor(colorAt(end)) < target) continue;
    let near = origin.l;
    let far = end;
    for (let iteration = 0; iteration < 32; iteration += 1) {
      const middle = (near + far) / 2;
      if (ratioFor(colorAt(middle)) >= target) far = middle;
      else near = middle;
    }
    const distance = Math.abs(far - origin.l);
    if (!best || distance < best.distance) best = { color: colorAt(far), distance };
  }
  return best?.color;
}
