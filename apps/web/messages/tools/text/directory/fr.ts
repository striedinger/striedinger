import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  "Markdown Editor": "Éditeur Markdown",
  "Write Markdown with a live, sanitized preview and export HTML":
    "Écrivez du Markdown avec un aperçu en direct assaini et exportez en HTML",
  "Markdown Toolkit": "Boîte à outils Markdown",
  "Tables of contents, link lists, formatting, and HTML to Markdown":
    "Tables des matières, listes de liens, mise en forme et HTML vers Markdown",
  "Text Cleaner": "Nettoyeur de texte",
  "Trim, dedupe, sort, shuffle, number, and clean up lines":
    "Rognez, dédoublonnez, triez, mélangez, numérotez et nettoyez des lignes",
  "Find and Replace": "Rechercher et remplacer",
  "Replace text with plain or regex search":
    "Remplacez du texte par recherche simple ou expression régulière",
  "Word Counter": "Compteur de mots",
  "Words, characters, sentences, reading time, and repeated words":
    "Mots, caractères, phrases, temps de lecture et mots répétés",
  "Text Extractor": "Extracteur de texte",
  "Pull URLs, emails, hashtags, mentions, numbers, or phone numbers out of text":
    "Extrayez URL, e-mails, hashtags, mentions, nombres ou téléphones d'un texte",
  "Lorem Ipsum": "Lorem Ipsum",
  "Placeholder paragraphs, sentences, or words": "Paragraphes, phrases ou mots de remplissage",
  "Case Converter": "Convertisseur de casse",
  "UPPER, lower, Title, Sentence, camelCase, snake_case, slugs, and more":
    "MAJUSCULES, minuscules, Titre, Phrase, camelCase, snake_case, slugs et plus",
  "Fancy Text": "Texte stylisé",
  "Bold, italic, script, bubble, upside-down, and other Unicode styles":
    "Gras, italique, cursive, bulles, à l'envers et autres styles Unicode",
  "Text Redactor": "Caviardeur de texte",
  "Black out emails, phone numbers, cards, and names":
    "Masquez e-mails, numéros de téléphone, cartes et noms",
  "Whitespace Visualizer": "Visualiseur d'espaces",
  "Reveal tabs, non-breaking spaces, and invisible characters":
    "Révélez tabulations, espaces insécables et caractères invisibles",
};
