import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  "Shared Drawing Canvas": "Tela da disegno condivisa",
  "Draw with everyone else on one shared canvas and watch their pens move live.":
    "Disegna con tutti gli altri su un'unica tela condivisa e guarda le loro penne muoversi dal vivo.",
  "Shared drawing area": "Area di disegno condivisa",
  "The saved drawing could not be loaded.": "Impossibile caricare il disegno salvato.",
  "Other people here: {count}": "Altre persone qui: {count}",
  "Not saved yet. Trying again…": "Non ancora salvato. Nuovo tentativo…",
  Canvas: "Tela",
  Size: "Dimensione",
  You: "Tu",
};
