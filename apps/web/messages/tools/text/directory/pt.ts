import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  "Markdown Editor": "Editor de Markdown",
  "Write Markdown with a live, sanitized preview and export HTML":
    "Escreva Markdown com pré-visualização ao vivo higienizada e exporte HTML",
  "Markdown Toolkit": "Kit de Markdown",
  "Tables of contents, link lists, formatting, and HTML to Markdown":
    "Sumários, listas de links, formatação e HTML para Markdown",
  "Text Cleaner": "Limpador de texto",
  "Trim, dedupe, sort, shuffle, number, and clean up lines":
    "Apare, remova duplicadas, ordene, embaralhe, numere e limpe linhas",
  "Find and Replace": "Localizar e substituir",
  "Replace text with plain or regex search":
    "Substitua texto com busca simples ou expressões regulares",
  "Word Counter": "Contador de palavras",
  "Words, characters, sentences, reading time, and repeated words":
    "Palavras, caracteres, frases, tempo de leitura e palavras repetidas",
  "Text Extractor": "Extrator de texto",
  "Pull URLs, emails, hashtags, mentions, numbers, or phone numbers out of text":
    "Extraia URLs, e-mails, hashtags, menções, números ou telefones de um texto",
  "Lorem Ipsum": "Lorem Ipsum",
  "Placeholder paragraphs, sentences, or words": "Parágrafos, frases ou palavras de preenchimento",
  "Case Converter": "Conversor de maiúsculas",
  "UPPER, lower, Title, Sentence, camelCase, snake_case, slugs, and more":
    "MAIÚSCULAS, minúsculas, Título, Frase, camelCase, snake_case, slugs e mais",
  "Fancy Text": "Texto estilizado",
  "Bold, italic, script, bubble, upside-down, and other Unicode styles":
    "Negrito, itálico, manuscrito, bolhas, de cabeça para baixo e outros estilos Unicode",
  "Text Redactor": "Ocultador de texto",
  "Black out emails, phone numbers, cards, and names": "Oculte e-mails, telefones, cartões e nomes",
  "Whitespace Visualizer": "Visualizador de espaços",
  "Reveal tabs, non-breaking spaces, and invisible characters":
    "Revele tabulações, espaços não separáveis e caracteres invisíveis",
};
