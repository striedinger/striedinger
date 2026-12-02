import type { GeneralCategory, UnicodeFlag } from "./unicode-info";
import type { UnicodeInspectorMessageKey } from "./unicode-inspector-messages";

export const categoryLabels = {
  Lu: "Uppercase letter",
  Ll: "Lowercase letter",
  Lt: "Titlecase letter",
  Lm: "Modifier letter",
  Lo: "Other letter",
  Mn: "Nonspacing mark",
  Mc: "Spacing mark",
  Me: "Enclosing mark",
  Nd: "Decimal digit",
  Nl: "Letter number",
  No: "Other number",
  Pc: "Connector punctuation",
  Pd: "Dash punctuation",
  Ps: "Open punctuation",
  Pe: "Close punctuation",
  Pi: "Initial quote",
  Pf: "Final quote",
  Po: "Other punctuation",
  Sm: "Math symbol",
  Sc: "Currency symbol",
  Sk: "Modifier symbol",
  So: "Other symbol",
  Zs: "Space separator",
  Zl: "Line separator",
  Zp: "Paragraph separator",
  Cc: "Control",
  Cf: "Format",
  Cs: "Surrogate",
  Co: "Private use",
  Cn: "Unassigned",
} as const satisfies Record<GeneralCategory, UnicodeInspectorMessageKey>;

export const flagLabels = {
  whitespace: "Whitespace",
  invisible: "Invisible",
  control: "Control character",
  combining: "Combining mark",
  emoji: "Emoji",
  bidi: "Bidirectional control",
  "private-use": "Private use",
  unassigned: "Unassigned",
  noncharacter: "Noncharacter",
  surrogate: "Lone surrogate",
} as const satisfies Record<UnicodeFlag, UnicodeInspectorMessageKey>;

/** Flags that mean a character could hide in or disguise text. */
export const warningFlags: ReadonlySet<UnicodeFlag> = new Set([
  "invisible",
  "control",
  "bidi",
  "noncharacter",
  "surrogate",
  "unassigned",
]);
