import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  "Shared Drawing Canvas": "Gemeinsame Zeichenfläche",
  "Draw with everyone else on one shared canvas and watch their pens move live.":
    "Zeichne mit allen anderen auf einer gemeinsamen Fläche und sieh ihren Stiften live zu.",
  "Shared drawing area": "Gemeinsamer Zeichenbereich",
  "The saved drawing could not be loaded.":
    "Die gespeicherte Zeichnung konnte nicht geladen werden.",
  "Other people here: {count}": "Andere Personen hier: {count}",
  "Not saved yet. Trying again…": "Noch nicht gespeichert. Neuer Versuch…",
  Canvas: "Zeichenfläche",
  Size: "Größe",
  You: "Du",
};
