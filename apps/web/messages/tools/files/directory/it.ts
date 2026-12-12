import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  "File Inspector": "Ispettore file",
  "Type, signature, metadata, and a hex view of any file":
    "Tipo, firma, metadati e vista esadecimale di qualsiasi file",
  "ZIP Tool": "Strumento ZIP",
  "Browse and extract ZIP files, or bundle files into one":
    "Sfoglia ed estrai file ZIP, o raggruppa più file in uno",
  "Folder Analyzer": "Analizzatore di cartelle",
  "See what takes up space in a folder and count files by type":
    "Scopri cosa occupa spazio in una cartella e conta i file per tipo",
  "Batch Rename": "Rinomina in blocco",
  "Rename many files with patterns and download them as a ZIP":
    "Rinomina molti file con modelli e scaricali come ZIP",
  "Duplicate Finder": "Trova duplicati",
  "Find identical files by content and compare two files":
    "Trova file identici per contenuto e confronta due file",
};
