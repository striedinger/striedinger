import type { SemverCalculatorMessageKey } from "./semver-calculator-messages";
import type { BumpType } from "./semver-tools";

/** The lazily loaded semver helpers. */
export type SemverTools = typeof import("./semver-tools");

export const bumpLabelKeys = {
  major: "Major",
  minor: "Minor",
  patch: "Patch",
  premajor: "Premajor",
  preminor: "Preminor",
  prepatch: "Prepatch",
  prerelease: "Prerelease",
} as const satisfies Record<BumpType, SemverCalculatorMessageKey>;
