import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  "File Inspector": "Inspetor de arquivos",
  "Type, signature, metadata, and a hex view of any file":
    "Tipo, assinatura, metadados e visualização hexadecimal de qualquer arquivo",
  "ZIP Tool": "Ferramenta ZIP",
  "Browse and extract ZIP files, or bundle files into one":
    "Explore e extraia arquivos ZIP ou junte arquivos em um só",
  "Folder Analyzer": "Analisador de pastas",
  "See what takes up space in a folder and count files by type":
    "Veja o que ocupa espaço em uma pasta e conte arquivos por tipo",
  "Batch Rename": "Renomear em lote",
  "Rename many files with patterns and download them as a ZIP":
    "Renomeie vários arquivos com padrões e baixe-os em um ZIP",
  "Duplicate Finder": "Localizador de duplicados",
  "Find identical files by content and compare two files":
    "Encontre arquivos idênticos pelo conteúdo e compare dois arquivos",
};
