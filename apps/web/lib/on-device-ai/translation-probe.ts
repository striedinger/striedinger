import { defineOnDeviceAiProbe, hasOnDeviceAi } from "./use-on-device-ai";

export const translationProbe = defineOnDeviceAiProbe(
  "LanguageDetector",
  "translation",
  async function checkTranslation() {
    if (!hasOnDeviceAi("Translator")) return "unavailable";
    const availability = await LanguageDetector.availability();
    return availability === "available" ? availability : "unavailable";
  },
);
