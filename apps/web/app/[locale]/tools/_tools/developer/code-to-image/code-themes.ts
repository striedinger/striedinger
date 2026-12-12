import { ownKeys } from "../../../../../../lib/values";
export const codeThemeIds = ["daylight", "paper", "midnight", "ocean", "ember", "forest"] as const;

export type CodeThemeId = (typeof codeThemeIds)[number];

export interface CodeTheme {
  readonly attribute: string;
  readonly background: string;
  readonly comment: string;
  readonly foreground: string;
  readonly function: string;
  readonly isDark: boolean;
  readonly keyword: string;
  readonly lineNumber: string;
  readonly number: string;
  readonly string: string;
  readonly tag: string;
  readonly title: string;
  readonly type: string;
  readonly variable: string;
}

export const codeThemes: Readonly<Record<CodeThemeId, CodeTheme>> = {
  daylight: {
    isDark: false,
    background: "#ffffff",
    foreground: "#1d1d1f",
    lineNumber: "#a1a1a6",
    title: "#6e6e73",
    comment: "#8a8a8e",
    keyword: "#ad3da4",
    string: "#c41a16",
    number: "#1c00cf",
    function: "#326d74",
    type: "#0b4f79",
    variable: "#3f6e75",
    attribute: "#947100",
    tag: "#0b4f79",
  },
  paper: {
    isDark: false,
    background: "#fbf7ef",
    foreground: "#3b3530",
    lineNumber: "#b7ad9f",
    title: "#8c8276",
    comment: "#9c9184",
    keyword: "#b0413e",
    string: "#4f7d3a",
    number: "#a35d14",
    function: "#2f6690",
    type: "#7a4f9a",
    variable: "#3b3530",
    attribute: "#a35d14",
    tag: "#b0413e",
  },
  midnight: {
    isDark: true,
    background: "#1c1c1e",
    foreground: "#f2f2f7",
    lineNumber: "#636366",
    title: "#98989d",
    comment: "#7f8c98",
    keyword: "#ff7ab2",
    string: "#ff8170",
    number: "#d9c97c",
    function: "#67b7a4",
    type: "#acf2e4",
    variable: "#78c2b3",
    attribute: "#d0a8ff",
    tag: "#5dd8ff",
  },
  ocean: {
    isDark: true,
    background: "#0f1b2d",
    foreground: "#dbe7f5",
    lineNumber: "#4b6584",
    title: "#8aa2c0",
    comment: "#6c86a6",
    keyword: "#82aaff",
    string: "#c3e88d",
    number: "#f78c6c",
    function: "#82e0ff",
    type: "#ffcb6b",
    variable: "#dbe7f5",
    attribute: "#c792ea",
    tag: "#ff6b8b",
  },
  ember: {
    isDark: true,
    background: "#221a17",
    foreground: "#f4e7dc",
    lineNumber: "#6f5b50",
    title: "#b39c8e",
    comment: "#8d776a",
    keyword: "#ff8f5a",
    string: "#f2c46d",
    number: "#ff6f91",
    function: "#ffd29a",
    type: "#9ed9a0",
    variable: "#f4e7dc",
    attribute: "#e3a6ff",
    tag: "#ff8f5a",
  },
  forest: {
    isDark: true,
    background: "#14211b",
    foreground: "#e1efe6",
    lineNumber: "#4f6b5d",
    title: "#97b3a4",
    comment: "#6f8d7d",
    keyword: "#7fd8a6",
    string: "#e6d58a",
    number: "#f59e7a",
    function: "#8cc8ff",
    type: "#b9a6ff",
    variable: "#e1efe6",
    attribute: "#ffb86b",
    tag: "#7fd8a6",
  },
};

export function getScopeColor(theme: CodeTheme, scope: string) {
  const [base = "", modifier = ""] = scope.split(".");
  switch (base) {
    case "comment":
    case "quote":
    case "doctag":
      return theme.comment;
    case "keyword":
    case "selector-tag":
    case "meta":
    case "deletion":
      return theme.keyword;
    case "string":
    case "regexp":
    case "addition":
    case "char":
    case "template-tag":
      return theme.string;
    case "number":
    case "literal":
    case "symbol":
    case "bullet":
      return theme.number;
    case "title":
      return modifier === "class" ? theme.type : theme.function;
    case "built_in":
    case "type":
    case "selector-class":
    case "section":
      return theme.type;
    case "attr":
    case "attribute":
    case "property":
    case "selector-attr":
    case "selector-pseudo":
    case "selector-id":
      return theme.attribute;
    case "variable":
    case "params":
    case "template-variable":
    case "subst":
      return theme.variable;
    case "tag":
    case "name":
      return theme.tag;
    default:
      return theme.foreground;
  }
}

export const backgroundPresets = {
  sunset: ["#ff9a8b", "#ff6a88", "#ff99ac"],
  ocean: ["#2193b0", "#6dd5ed"],
  grape: ["#7f5af0", "#c86dd7"],
  mint: ["#43e97b", "#38f9d7"],
  peach: ["#f6d365", "#fda085"],
  slate: ["#232526", "#414345"],
} as const satisfies Readonly<Record<string, readonly string[]>>;

export type BackgroundPresetId = keyof typeof backgroundPresets;

export const backgroundPresetIds = ownKeys(backgroundPresets);
