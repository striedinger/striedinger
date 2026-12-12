export function getImageDescriptionOptions(locale: string): LanguageModelOptions {
  return {
    expectedInputs: [{ type: "image" }, { type: "text", languages: ["en"] }],
    expectedOutputs: [{ type: "text", languages: [locale] }],
  };
}
