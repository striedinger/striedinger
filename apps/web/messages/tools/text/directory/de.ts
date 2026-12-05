import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  "Markdown Editor": "Markdown-Editor",
  "Write Markdown with a live, sanitized preview and export HTML":
    "Markdown mit bereinigter Live-Vorschau schreiben und als HTML exportieren",
  "Markdown Toolkit": "Markdown-Werkzeugkasten",
  "Tables of contents, link lists, formatting, and HTML to Markdown":
    "Inhaltsverzeichnisse, Linklisten, Formatierung und HTML zu Markdown",
  "Text Cleaner": "Textbereiniger",
  "Trim, dedupe, sort, shuffle, number, and clean up lines":
    "Zeilen kürzen, entdoppeln, sortieren, mischen, nummerieren und bereinigen",
  "Find and Replace": "Suchen und Ersetzen",
  "Replace text with plain or regex search":
    "Text mit einfacher Suche oder regulären Ausdrücken ersetzen",
  "Word Counter": "Wortzähler",
  "Words, characters, sentences, reading time, and repeated words":
    "Wörter, Zeichen, Sätze, Lesezeit und wiederholte Wörter",
  "Text Extractor": "Textextraktor",
  "Pull URLs, emails, hashtags, mentions, numbers, or phone numbers out of text":
    "URLs, E-Mails, Hashtags, Erwähnungen, Zahlen oder Telefonnummern aus Text ziehen",
  "Lorem Ipsum": "Lorem Ipsum",
  "Placeholder paragraphs, sentences, or words": "Platzhalter-Absätze, -Sätze oder -Wörter",
  "Case Converter": "Groß-/Kleinschreibung umwandeln",
  "UPPER, lower, Title, Sentence, camelCase, snake_case, slugs, and more":
    "GROSS, klein, Titel, Satz, camelCase, snake_case, Slugs und mehr",
  "Fancy Text": "Schicker Text",
  "Bold, italic, script, bubble, upside-down, and other Unicode styles":
    "Fett, kursiv, Schreibschrift, Blasen, kopfüber und weitere Unicode-Stile",
  "Text Redactor": "Textschwärzer",
  "Black out emails, phone numbers, cards, and names":
    "E-Mails, Telefonnummern, Karten und Namen schwärzen",
  "Whitespace Visualizer": "Leerraum-Anzeige",
  "Reveal tabs, non-breaking spaces, and invisible characters":
    "Tabs, geschützte Leerzeichen und unsichtbare Zeichen sichtbar machen",
};
