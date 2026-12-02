import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { DelimiterChoice } from "./delimited-text";

/** The strings that name each delimiter a data tool reads. */
export const delimiterMessageKeys = [
  "Delimiter",
  "Auto",
  "Comma",
  "Semicolon",
  "Tab",
  "Pipe",
] as const;

type DelimiterMessageKey = (typeof delimiterMessageKeys)[number];

const delimiterChoices = [
  "auto",
  ",",
  ";",
  "\t",
  "|",
] as const satisfies readonly DelimiterChoice[];

const delimiterLabelKeys = {
  auto: "Auto",
  ",": "Comma",
  ";": "Semicolon",
  "\t": "Tab",
  "|": "Pipe",
} as const satisfies Record<DelimiterChoice, DelimiterMessageKey>;

/** Options for a delimiter picker; `includeAuto` adds detection from the text. */
export function getDelimiterOptions(
  messages: ToolMessages<DelimiterMessageKey>,
  includeAuto: boolean,
) {
  return delimiterChoices
    .filter(function isOffered(choice) {
      return includeAuto || choice !== "auto";
    })
    .map(function createOption(value) {
      return { value, label: messages[delimiterLabelKeys[value]] };
    });
}
