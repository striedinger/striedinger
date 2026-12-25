import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  "Shared Drawing Canvas": "Lienzo de dibujo compartido",
  "Draw with everyone else on one shared canvas and watch their pens move live.":
    "Dibuja con todo el mundo en un mismo lienzo y mira cómo se mueven sus lápices en directo.",
  "Shared drawing area": "Área de dibujo compartida",
  "The saved drawing could not be loaded.": "No se pudo cargar el dibujo guardado.",
  "Other people here: {count}": "Otras personas aquí: {count}",
  "Not saved yet. Trying again…": "Aún sin guardar. Reintentando…",
  Canvas: "Lienzo",
  Size: "Tamaño",
  You: "Tú",
};
