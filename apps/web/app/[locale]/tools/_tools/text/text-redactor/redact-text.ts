export const sensitiveDataTypes = [
  "email",
  "phone",
  "card",
  "iban",
  "ssn",
  "ip",
  "url",
  "date",
  "name",
  "custom",
] as const;

export type SensitiveDataType = (typeof sensitiveDataTypes)[number];

export type RedactionStyle = "blocks" | "redacted" | "labels" | "partial";

export interface SensitiveMatch {
  end: number;
  /** Stable while the text and settings stay the same: the type and the offsets. */
  id: string;
  start: number;
  type: SensitiveDataType;
  value: string;
}

export interface DetectionSettings {
  customPattern: string;
  /** Words or phrases to redact, one per line or separated by commas. */
  customWords: string;
  enabledTypes: ReadonlySet<SensitiveDataType>;
  /** Names to redact, one per line or separated by commas. */
  names: string;
}

const detectors: readonly (readonly [SensitiveDataType, RegExp, ((value: string) => boolean)?])[] =
  [
    ["email", /(?<![\p{L}\p{N}._%+-])[\p{L}\p{N}._%+-]+@(?:[\p{L}\p{N}-]+\.)+\p{L}{2,}/gu],
    ["url", /\b(?:https?:\/\/|www\.)[^\s<>"'`]+[^\s<>"'`.,;:!?)\]]/giu],
    ["iban", /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,4})?\b/gu, isValidIban],
    ["card", /(?<![\p{N}-])\d(?:[ -]?\d){12,18}(?![\p{N}])/gu, isValidCardNumber],
    ["ssn", /(?<![\p{N}-])(?!000|666|9\d\d)\d{3}-(?!00)\d{2}-(?!0000)\d{4}(?![\p{N}-])/gu],
    [
      "ip",
      /(?<![\p{N}.])(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(?![\p{N}]|\.\d)|(?<![\p{L}\p{N}:])(?:[0-9a-f]{1,4}:){7}[0-9a-f]{1,4}(?![\p{L}\p{N}:])|(?<![\p{L}\p{N}:])(?:[0-9a-f]{1,4}:){1,6}:(?:[0-9a-f]{1,4}(?::[0-9a-f]{1,4})*)?(?![\p{L}\p{N}:])/giu,
    ],
    [
      "date",
      /(?<![\p{L}\p{N}])(?:\d{4}-\d{2}-\d{2}|\d{1,2}[./-]\d{1,2}[./-]\d{2,4}|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2},? \d{4}|\d{1,2} (?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{4})(?![\p{L}\p{N}])/giu,
    ],
    [
      "phone",
      /(?<![\p{L}\p{N}_+])(?:\+\d{1,3}[\s.-]?)?(?:\(\d{1,4}\)[\s.-]?)?\d{2,4}(?:[\s.-]?\d{2,4}){1,4}(?![\p{L}\p{N}_])/gu,
      isPlausiblePhone,
    ],
  ];

/** Checks a card number's Luhn checksum, ignoring spaces and hyphens. */
export function isValidCardNumber(value: string) {
  const digits = value.replaceAll(/[\s-]/g, "");
  if (!/^\d{13,19}$/.test(digits)) return false;
  let sum = 0;
  for (let index = 0; index < digits.length; index += 1) {
    let digit = Number(digits[digits.length - 1 - index]);
    if (index % 2 === 1) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
  }
  return sum % 10 === 0;
}

/** Checks an IBAN's ISO 13616 mod-97 checksum. */
export function isValidIban(value: string) {
  const compact = value.replaceAll(" ", "").toUpperCase();
  if (!/^[A-Z]{2}\d{2}[A-Z0-9]{11,30}$/.test(compact)) return false;
  const rearranged = compact.slice(4) + compact.slice(0, 4);
  let remainder = 0;
  for (const character of rearranged) {
    const digits = /\d/.test(character) ? character : String((character.codePointAt(0) ?? 0) - 55);
    for (const digit of digits) remainder = (remainder * 10 + Number(digit)) % 97;
  }
  return remainder === 1;
}

function isPlausiblePhone(value: string) {
  const digits = value.replaceAll(/\D/g, "").length;
  return digits >= 7 && digits <= 15 && (value.startsWith("+") || /[\s().-]/.test(value));
}

function escapeRegExp(text: string) {
  return text.replaceAll(/[.*+?^${}()|[\]\\]/g, String.raw`\$&`);
}

function splitList(list: string) {
  return list
    .split(/[\n,]/)
    .map(function trimEntry(entry) {
      return entry.trim();
    })
    .filter(Boolean);
}

function createListPattern(list: string) {
  const entries = splitList(list).toSorted(function longestFirst(first, second) {
    return second.length - first.length;
  });
  if (entries.length === 0) return undefined;
  return new RegExp(
    String.raw`(?<![\p{L}\p{N}_])(?:${entries.map(escapeRegExp).join("|")})(?![\p{L}\p{N}_])`,
    "giu",
  );
}

/** Compiles a custom pattern, returning the pattern or the engine's error message. */
export function compilePattern(pattern: string): RegExp | string {
  try {
    return new RegExp(pattern, "gu");
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
}

/** A detection request that can be posted to a worker. */
export interface DetectionRequest {
  customPattern: string;
  customWords: string;
  enabledTypes: SensitiveDataType[];
  names: string;
  text: string;
}

export interface DetectionResult {
  matches: SensitiveMatch[];
  /** The text the matches were found in. */
  text: string;
}

/** Runs `detectSensitiveData` for a request posted to the detection worker. */
export function runDetection(request: DetectionRequest): DetectionResult {
  return {
    text: request.text,
    matches: detectSensitiveData(request.text, {
      ...request,
      enabledTypes: new Set(request.enabledTypes),
    }),
  };
}

/** Finds sensitive data, keeping the earliest and then longest match where matches overlap. */
export function detectSensitiveData(text: string, settings: DetectionSettings) {
  const candidates: SensitiveMatch[] = [];
  function collect(
    type: SensitiveDataType,
    pattern: RegExp,
    validate?: (value: string) => boolean,
  ) {
    for (const match of text.matchAll(pattern)) {
      const value = match[0];
      if (!value || (validate && !validate(value))) continue;
      const start = match.index;
      candidates.push({ end: start + value.length, id: `${type}:${start}`, start, type, value });
    }
  }

  const namePattern = createListPattern(settings.names);
  if (namePattern && settings.enabledTypes.has("name")) collect("name", namePattern);
  if (settings.enabledTypes.has("custom")) {
    const wordPattern = createListPattern(settings.customWords);
    if (wordPattern) collect("custom", wordPattern);
    const customPattern = settings.customPattern
      ? compilePattern(settings.customPattern)
      : undefined;
    if (customPattern instanceof RegExp) collect("custom", customPattern);
  }
  for (const [type, pattern, validate] of detectors) {
    if (settings.enabledTypes.has(type)) collect(type, pattern, validate);
  }

  const sorted = candidates.toSorted(function byPosition(first, second) {
    return first.start - second.start || second.end - first.end;
  });
  const matches: SensitiveMatch[] = [];
  for (const candidate of sorted) {
    const previous = matches.at(-1);
    if (!previous || candidate.start >= previous.end) matches.push(candidate);
  }
  return matches;
}

function maskPartially(value: string) {
  const visibleCount = 4;
  let remainingVisible = visibleCount;
  return Array.from(value)
    .toReversed()
    .map(function maskCharacter(character) {
      if (!/[\p{L}\p{N}]/u.test(character)) return character;
      if (remainingVisible > 0) {
        remainingVisible -= 1;
        return character;
      }
      return "•";
    })
    .toReversed()
    .join("");
}

/** The replacement for one match in a redaction style. */
function getRedaction(match: SensitiveMatch, style: RedactionStyle) {
  switch (style) {
    case "blocks":
      return Array.from(match.value, function block(character) {
        return /\s/.test(character) ? character : "█";
      }).join("");
    case "redacted":
      return "[REDACTED]";
    case "labels":
      return `[${match.type.toUpperCase()}]`;
    case "partial":
      return maskPartially(match.value);
  }
}

/** Replaces the selected matches, which must be sorted and non-overlapping. */
export function redactText(
  text: string,
  matches: readonly SensitiveMatch[],
  excludedIds: ReadonlySet<string>,
  style: RedactionStyle,
) {
  let result = "";
  let cursor = 0;
  for (const match of matches) {
    if (excludedIds.has(match.id)) continue;
    result += text.slice(cursor, match.start) + getRedaction(match, style);
    cursor = match.end;
  }
  return result + text.slice(cursor);
}
