import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  "Shared Drawing Canvas": "Tela de desenho compartilhada",
  "Draw with everyone else on one shared canvas and watch their pens move live.":
    "Desenhe com todo mundo em uma única tela e veja as canetas se movendo ao vivo.",
  "Shared drawing area": "Área de desenho compartilhada",
  "The saved drawing could not be loaded.": "Não foi possível carregar o desenho salvo.",
  "Other people here: {count}": "Outras pessoas aqui: {count}",
  "Not saved yet. Trying again…": "Ainda não foi salvo. Tentando de novo…",
  Canvas: "Tela",
  Size: "Tamanho",
  You: "Você",
};
