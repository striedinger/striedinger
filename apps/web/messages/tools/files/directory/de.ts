import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  "File Inspector": "Datei-Inspektor",
  "Type, signature, metadata, and a hex view of any file":
    "Typ, Signatur, Metadaten und Hex-Ansicht jeder Datei",
  "ZIP Tool": "ZIP-Werkzeug",
  "Browse and extract ZIP files, or bundle files into one":
    "ZIP-Dateien durchsuchen und entpacken oder Dateien bündeln",
  "Folder Analyzer": "Ordner-Analyse",
  "See what takes up space in a folder and count files by type":
    "Sieh, was in einem Ordner Platz belegt, und zähle Dateien nach Typ",
  "Batch Rename": "Stapelumbenennung",
  "Rename many files with patterns and download them as a ZIP":
    "Viele Dateien mit Mustern umbenennen und als ZIP laden",
  "Duplicate Finder": "Duplikatsuche",
  "Find identical files by content and compare two files":
    "Inhaltsgleiche Dateien finden und zwei Dateien vergleichen",
};
