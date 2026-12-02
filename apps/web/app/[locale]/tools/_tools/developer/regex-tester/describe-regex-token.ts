import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { RegexToken, RegexTokenKind } from "./regex-explain";
import type { RegexTesterMessageKey } from "./regex-tester-messages";

import { formatMessage } from "../../../../../../components/tools/tool-messages";

const tokenMessages: Record<RegexTokenKind, RegexTesterMessageKey> = {
  alternation: "Or",
  any: "Any character except line breaks",
  backreference: "Same text as group {value}",
  class: "One character from the set {value}",
  "class-negated": "One character not in the set {value}",
  control: "Control character {value}",
  digit: "A digit (0–9)",
  end: "End of the text",
  escaped: "The character “{value}”",
  "group-capture": "Start of capturing group {value}",
  "group-close": "End of group",
  "group-lookahead": "Lookahead: followed by",
  "group-lookahead-negative": "Negative lookahead: not followed by",
  "group-lookbehind": "Lookbehind: preceded by",
  "group-lookbehind-negative": "Negative lookbehind: not preceded by",
  "group-modifiers": "Start of group with flags {value}",
  "group-named": "Start of group {number} named “{value}”",
  "group-non-capturing": "Start of non-capturing group",
  literal: "The character “{value}”",
  "named-backreference": "Same text as the group named “{value}”",
  "not-digit": "Any character except a digit",
  "not-whitespace": "Any character except whitespace",
  "not-word": "Any character except a word character",
  "not-word-boundary": "Not a word boundary",
  property: "A character with the Unicode property {value}",
  "property-negated": "A character without the Unicode property {value}",
  "quantifier-exact": "Exactly {value} times",
  "quantifier-min": "At least {value} times",
  "quantifier-optional": "Optional (zero or one time)",
  "quantifier-plus": "One or more times",
  "quantifier-range": "Between {value} and {maximum} times",
  "quantifier-star": "Zero or more times",
  start: "Start of the text",
  unicode: "The character {value}",
  whitespace: "A whitespace character",
  word: "A word character (letter, digit, or underscore)",
  "word-boundary": "A word boundary",
};

function selectMessageKey(token: RegexToken, flags: string): RegexTesterMessageKey {
  if (token.kind === "any" && flags.includes("s")) return "Any character";
  if (token.kind === "start" && flags.includes("m")) return "Start of a line";
  if (token.kind === "end" && flags.includes("m")) return "End of a line";
  return tokenMessages[token.kind];
}

/** Explains one token of a pattern in the reader's language. */
export function describeRegexToken(
  token: RegexToken,
  flags: string,
  messages: ToolMessages<RegexTesterMessageKey>,
) {
  return formatMessage(messages[selectMessageKey(token, flags)], {
    maximum: token.maximum,
    number: token.maximum,
    value: token.value,
  });
}
