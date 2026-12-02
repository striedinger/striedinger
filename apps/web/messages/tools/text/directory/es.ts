import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  "Markdown Editor": "Editor de Markdown",
  "Write Markdown with a live, sanitized preview and export HTML":
    "Escribe Markdown con una vista previa en vivo y saneada, y exporta HTML",
  "Markdown Toolkit": "Kit de Markdown",
  "Tables of contents, link lists, formatting, and HTML to Markdown":
    "Índices, listas de enlaces, formato y HTML a Markdown",
  "Text Cleaner": "Limpiador de texto",
  "Trim, dedupe, sort, shuffle, number, and clean up lines":
    "Recorta, quita duplicados, ordena, mezcla, numera y limpia líneas",
  "Find and Replace": "Buscar y reemplazar",
  "Replace text with plain or regex search":
    "Reemplaza texto con búsqueda simple o con expresiones regulares",
  "Word Counter": "Contador de palabras",
  "Words, characters, sentences, reading time, and repeated words":
    "Palabras, caracteres, oraciones, tiempo de lectura y palabras repetidas",
  "Text Extractor": "Extractor de texto",
  "Pull URLs, emails, hashtags, mentions, numbers, or phone numbers out of text":
    "Extrae URL, correos, hashtags, menciones, números o teléfonos de un texto",
  "Lorem Ipsum": "Lorem Ipsum",
  "Placeholder paragraphs, sentences, or words": "Párrafos, oraciones o palabras de relleno",
  "Case Converter": "Conversor de mayúsculas",
  "UPPER, lower, Title, Sentence, camelCase, snake_case, slugs, and more":
    "MAYÚSCULAS, minúsculas, Título, Oración, camelCase, snake_case, slugs y más",
  "Fancy Text": "Texto decorado",
  "Bold, italic, script, bubble, upside-down, and other Unicode styles":
    "Negrita, cursiva, manuscrita, burbujas, al revés y otros estilos Unicode",
  "Text Redactor": "Ocultador de texto",
  "Black out emails, phone numbers, cards, and names":
    "Tacha correos, teléfonos, tarjetas y nombres",
  "Whitespace Visualizer": "Visor de espacios en blanco",
  "Reveal tabs, non-breaking spaces, and invisible characters":
    "Muestra tabulaciones, espacios de no separación y caracteres invisibles",
};
