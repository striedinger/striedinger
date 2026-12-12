import type { SemverCalculatorMessageKey } from "./semver-calculator-messages";
import type * as SemverToolsModule from "./semver-tools";
import type { BumpType } from "./semver-tools";

export type SemverTools = typeof SemverToolsModule;

export const bumpLabelKeys = {
  major: "Major",
  minor: "Minor",
  patch: "Patch",
  premajor: "Premajor",
  preminor: "Preminor",
  prepatch: "Prepatch",
  prerelease: "Prerelease",
} as const satisfies Record<BumpType, SemverCalculatorMessageKey>;
