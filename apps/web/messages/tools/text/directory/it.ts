import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  "Markdown Editor": "Editor Markdown",
  "Write Markdown with a live, sanitized preview and export HTML":
    "Scrivi Markdown con un'anteprima dal vivo sanificata ed esporta in HTML",
  "Markdown Toolkit": "Strumenti Markdown",
  "Tables of contents, link lists, formatting, and HTML to Markdown":
    "Sommari, elenchi di link, formattazione e da HTML a Markdown",
  "Text Cleaner": "Pulizia testo",
  "Trim, dedupe, sort, shuffle, number, and clean up lines":
    "Rifila, deduplica, ordina, mescola, numera e ripulisci le righe",
  "Find and Replace": "Trova e sostituisci",
  "Replace text with plain or regex search":
    "Sostituisci testo con ricerca semplice o con espressioni regolari",
  "Word Counter": "Conta parole",
  "Words, characters, sentences, reading time, and repeated words":
    "Parole, caratteri, frasi, tempo di lettura e parole ripetute",
  "Text Extractor": "Estrattore di testo",
  "Pull URLs, emails, hashtags, mentions, numbers, or phone numbers out of text":
    "Estrai URL, email, hashtag, menzioni, numeri o telefoni da un testo",
  "Lorem Ipsum": "Lorem Ipsum",
  "Placeholder paragraphs, sentences, or words": "Paragrafi, frasi o parole segnaposto",
  "Case Converter": "Convertitore di maiuscole",
  "UPPER, lower, Title, Sentence, camelCase, snake_case, slugs, and more":
    "MAIUSCOLO, minuscolo, Titolo, Frase, camelCase, snake_case, slug e altro",
  "Fancy Text": "Testo decorato",
  "Bold, italic, script, bubble, upside-down, and other Unicode styles":
    "Grassetto, corsivo, calligrafico, bolle, capovolto e altri stili Unicode",
  "Text Redactor": "Oscuratore di testo",
  "Black out emails, phone numbers, cards, and names":
    "Oscura email, numeri di telefono, carte e nomi",
  "Whitespace Visualizer": "Visualizzatore di spazi",
  "Reveal tabs, non-breaking spaces, and invisible characters":
    "Mostra tabulazioni, spazi unificatori e caratteri invisibili",
};
