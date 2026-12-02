export const nameCases = [
  "keep",
  "lower",
  "upper",
  "title",
  "sentence",
  "camel",
  "kebab",
  "snake",
] as const;

export type NameCase = (typeof nameCases)[number];

export const extensionCases = ["keep", "lower", "upper"] as const;

export type ExtensionCase = (typeof extensionCases)[number];

export interface RenameOptions {
  caseMode: NameCase;
  counterPadding: number;
  counterStart: number;
  counterStep: number;
  extensionCase: ExtensionCase;
  find: string;
  matchCase: boolean;
  /** The new name without its extension, built from tokens such as `{name}` and `{n}`. */
  pattern: string;
  prefix: string;
  /** Every character listed here is removed from the new name. */
  removeCharacters: string;
  replace: string;
  suffix: string;
  trim: boolean;
  useRegex: boolean;
}

export const defaultRenameOptions: RenameOptions = {
  caseMode: "keep",
  counterPadding: 3,
  counterStart: 1,
  counterStep: 1,
  extensionCase: "keep",
  find: "",
  matchCase: false,
  pattern: "{name}",
  prefix: "",
  removeCharacters: "",
  replace: "",
  suffix: "",
  trim: true,
  useRegex: false,
};

export interface RenameSource {
  lastModified: number;
  name: string;
  /** The name of the folder the file came from, if it was picked with a folder. */
  parent: string;
  size: number;
}

export type RenameIssue = "duplicate" | "empty" | "invalid";

export interface RenamePlan {
  names: { issue: RenameIssue | null; name: string }[];
  /** The find pattern is not a valid regular expression. */
  regexError: boolean;
}

// oxlint-disable-next-line no-control-regex -- File names cannot contain control characters.
const invalidCharacters = /[/\\:*?"<>|\u0000-\u001f]/;

/** Works out every new name at once, so duplicates across the batch can be flagged. */
export function planRenames(sources: readonly RenameSource[], options: RenameOptions): RenamePlan {
  let findPattern: RegExp | null = null;
  let regexError = false;
  if (options.find !== "") {
    try {
      findPattern = new RegExp(
        options.useRegex ? options.find : escapeRegExp(options.find),
        options.matchCase ? "gu" : "giu",
      );
    } catch {
      regexError = true;
    }
  }

  const names = sources.map(function renameSource(source, index) {
    const { base, extension } = splitName(source.name);
    let name = expandTokens(options.pattern, source, base, extension, index, options);
    if (findPattern) name = name.replace(findPattern, options.replace);
    if (options.removeCharacters !== "") {
      const removed = new Set(options.removeCharacters);
      name = Array.from(name)
        .filter(function isKept(character) {
          return !removed.has(character);
        })
        .join("");
    }
    name = applyCase(name, options.caseMode);
    if (options.trim) name = name.replaceAll(/\s+/g, " ").trim();
    name = `${options.prefix}${name}${options.suffix}`;
    const newExtension =
      options.extensionCase === "lower"
        ? extension.toLowerCase()
        : options.extensionCase === "upper"
          ? extension.toUpperCase()
          : extension;
    return name === "" ? "" : newExtension ? `${name}.${newExtension}` : name;
  });

  const counts = new Map<string, number>();
  for (const name of names) {
    const key = name.toLowerCase();
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  return {
    regexError,
    names: names.map(function describeName(name) {
      const issue: RenameIssue | null =
        name === ""
          ? "empty"
          : invalidCharacters.test(name) || name === "." || name === ".."
            ? "invalid"
            : (counts.get(name.toLowerCase()) ?? 0) > 1
              ? "duplicate"
              : null;
      return { issue, name };
    }),
  };
}

/** Splits `photo.final.JPG` into `photo.final` and `JPG`. */
function splitName(fileName: string) {
  const dotIndex = fileName.lastIndexOf(".");
  return dotIndex > 0
    ? { base: fileName.slice(0, dotIndex), extension: fileName.slice(dotIndex + 1) }
    : { base: fileName, extension: "" };
}

function expandTokens(
  pattern: string,
  source: RenameSource,
  base: string,
  extension: string,
  index: number,
  options: RenameOptions,
) {
  return pattern.replaceAll(
    /\{(\w+)(?::(\d+))?\}/g,
    function expandToken(match, token: string, argument?: string) {
      switch (token.toLowerCase()) {
        case "name":
          return base;
        case "ext":
          return extension;
        case "n": {
          const value = options.counterStart + index * options.counterStep;
          const padding = argument === undefined ? options.counterPadding : Number(argument);
          const digits = String(Math.abs(value)).padStart(Math.max(0, padding), "0");
          return value < 0 ? `-${digits}` : digits;
        }
        case "date":
          return formatDate(source.lastModified);
        case "time":
          return formatTime(source.lastModified);
        case "size":
          return formatCompactSize(source.size);
        case "parent":
          return source.parent;
        default:
          return match;
      }
    },
  );
}

function formatDate(timestamp: number) {
  const date = new Date(timestamp);
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

function formatTime(timestamp: number) {
  const date = new Date(timestamp);
  return `${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
}

function pad(value: number) {
  return String(value).padStart(2, "0");
}

function formatCompactSize(bytes: number) {
  const units = ["B", "KB", "MB", "GB", "TB"];
  let value = bytes;
  let unitIndex = 0;
  while (value >= 1000 && unitIndex < units.length - 1) {
    value /= 1000;
    unitIndex += 1;
  }
  const rounded = unitIndex === 0 ? String(value) : String(Math.round(value * 10) / 10);
  return `${rounded}${units[unitIndex] ?? "B"}`;
}

function applyCase(name: string, caseMode: NameCase) {
  switch (caseMode) {
    case "keep":
      return name;
    case "lower":
      return name.toLocaleLowerCase();
    case "upper":
      return name.toLocaleUpperCase();
    case "title":
      return name
        .toLocaleLowerCase()
        .replaceAll(
          /(^|[\s_\-.([])(\p{L})/gu,
          function capitalize(_match, before: string, letter: string) {
            return before + letter.toLocaleUpperCase();
          },
        );
    case "sentence":
      return name.charAt(0).toLocaleUpperCase() + name.slice(1).toLocaleLowerCase();
    case "camel":
      return splitWords(name)
        .map(function camelWord(word, index) {
          const lower = word.toLocaleLowerCase();
          return index === 0 ? lower : lower.charAt(0).toLocaleUpperCase() + lower.slice(1);
        })
        .join("");
    case "kebab":
      return splitWords(name).join("-").toLocaleLowerCase();
    case "snake":
      return splitWords(name).join("_").toLocaleLowerCase();
  }
}

function splitWords(name: string) {
  return name.replaceAll(/(\p{Ll})(\p{Lu})/gu, "$1 $2").match(/[\p{L}\p{N}]+/gu) ?? [];
}

function escapeRegExp(text: string) {
  return text.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
}
