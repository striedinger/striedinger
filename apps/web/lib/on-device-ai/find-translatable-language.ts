const minimumConfidence = 0.7;

let detectorPromise: Promise<LanguageDetectorSession> | null = null;

function getDetector() {
  detectorPromise ??= LanguageDetector.create();
  return detectorPromise;
}

function getBaseLanguage(language: string) {
  return language.toLowerCase().split("-")[0] ?? language;
}

export interface TranslatableLanguage {
  readonly isReady: boolean;
  readonly sourceLanguage: string;
}

export async function findTranslatableLanguage(
  text: string,
  targetLanguage: string,
): Promise<TranslatableLanguage | null> {
  const detector = await getDetector();
  const [best] = await detector.detect(text);
  if (!best || best.confidence < minimumConfidence || best.detectedLanguage === "und") return null;
  const sourceLanguage = getBaseLanguage(best.detectedLanguage);
  if (sourceLanguage === getBaseLanguage(targetLanguage)) return null;
  const availability = await Translator.availability({ sourceLanguage, targetLanguage });
  if (availability === "unavailable") return null;
  return { isReady: availability === "available", sourceLanguage };
}
