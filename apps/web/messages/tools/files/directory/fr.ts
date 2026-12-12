import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  "File Inspector": "Inspecteur de fichiers",
  "Type, signature, metadata, and a hex view of any file":
    "Type, signature, métadonnées et vue hexadécimale de n’importe quel fichier",
  "ZIP Tool": "Outil ZIP",
  "Browse and extract ZIP files, or bundle files into one":
    "Parcourez et extrayez des fichiers ZIP, ou regroupez des fichiers en un seul",
  "Folder Analyzer": "Analyseur de dossiers",
  "See what takes up space in a folder and count files by type":
    "Découvrez ce qui prend de la place dans un dossier et comptez les fichiers par type",
  "Batch Rename": "Renommage par lots",
  "Rename many files with patterns and download them as a ZIP":
    "Renommez de nombreux fichiers avec des modèles et téléchargez-les en ZIP",
  "Duplicate Finder": "Détecteur de doublons",
  "Find identical files by content and compare two files":
    "Trouvez les fichiers identiques par leur contenu et comparez deux fichiers",
};
