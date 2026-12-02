export const loremIpsumMessageKeys = [
  "Output",
  "Copy",
  "Copied",
  "Format",
  "Regenerate",
  "Everything runs on this device. Nothing is uploaded.",
  "Paragraphs",
  "Sentences",
  "Words",
  "List items",
  "Count",
  "Plain text",
  "HTML",
  "Markdown",
  "Start with “Lorem ipsum”",
  "Words from",
  "Classic passage",
  "Random Latin",
] as const;

export type LoremIpsumMessageKey = (typeof loremIpsumMessageKeys)[number];
