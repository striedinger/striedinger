import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  "File Inspector": "Inspector de archivos",
  "Type, signature, metadata, and a hex view of any file":
    "Tipo, firma, metadatos y vista hexadecimal de cualquier archivo",
  "ZIP Tool": "Herramienta ZIP",
  "Browse and extract ZIP files, or bundle files into one":
    "Explora y extrae archivos ZIP, o agrupa archivos en uno",
  "Folder Analyzer": "Analizador de carpetas",
  "See what takes up space in a folder and count files by type":
    "Descubre qué ocupa espacio en una carpeta y cuenta archivos por tipo",
  "Batch Rename": "Renombrado por lotes",
  "Rename many files with patterns and download them as a ZIP":
    "Renombra muchos archivos con patrones y descárgalos en un ZIP",
  "Duplicate Finder": "Buscador de duplicados",
  "Find identical files by content and compare two files":
    "Encuentra archivos idénticos por su contenido y compara dos archivos",
};
