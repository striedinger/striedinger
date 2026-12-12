export function getJsonQuestionOptions(locale: string): LanguageModelOptions {
  return {
    expectedInputs: [{ type: "text", languages: ["en", locale] }],
    expectedOutputs: [{ type: "text", languages: [locale] }],
  };
}
