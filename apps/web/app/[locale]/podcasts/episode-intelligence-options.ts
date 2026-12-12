export function getEpisodeSummaryOptions(locale: string): SummarizerOptions {
  return {
    expectedInputLanguages: [...new Set(["en", locale])],
    format: "plain-text",
    length: "short",
    outputLanguage: locale,
    type: "key-points",
  };
}

export const minimumSummarizedCharacters = 280;
