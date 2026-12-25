import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  "Shared Drawing Canvas": "Toile de dessin partagée",
  "Draw with everyone else on one shared canvas and watch their pens move live.":
    "Dessinez avec tout le monde sur une même toile et regardez leurs stylos bouger en direct.",
  "Shared drawing area": "Zone de dessin partagée",
  "The saved drawing could not be loaded.": "Impossible de charger le dessin enregistré.",
  "Other people here: {count}": "Autres personnes ici : {count}",
  "Not saved yet. Trying again…": "Pas encore enregistré. Nouvel essai…",
  Canvas: "Toile",
  Size: "Taille",
  You: "Vous",
};
