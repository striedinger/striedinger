import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  JSON: "JSON",
  "Validate, format, and explore JSON": "Validez, formatez et explorez du JSON",
  "JSON Transformer": "Transformateur JSON",
  "Minify, sort keys, flatten, unflatten, escape, and unescape JSON":
    "Minifiez, triez les clés, aplatissez, reconstruisez, échappez et déséchappez du JSON",
  "JSONPath Tester": "Testeur JSONPath",
  "Query JSON with JSONPath expressions and filters":
    "Interrogez du JSON avec des expressions et filtres JSONPath",
  "JSON Diff": "Comparateur JSON",
  "Compare two JSON documents, ignoring key order":
    "Comparez deux documents JSON sans tenir compte de l’ordre des clés",
  "JSON Schema Generator": "Générateur de JSON Schema",
  "Infer a JSON Schema from samples and validate JSON against it":
    "Déduisez un JSON Schema à partir d’échantillons et validez du JSON avec",
  "JSON to TypeScript": "JSON vers TypeScript",
  "Generate TypeScript types from a JSON sample":
    "Générez des types TypeScript à partir d’un exemple JSON",
  "Data Converter": "Convertisseur de données",
  "Convert between CSV, TSV, JSON, YAML, XML, SQL, and Markdown tables":
    "Convertissez entre CSV, TSV, JSON, YAML, XML, SQL et tableaux Markdown",
  "CSV Studio": "Studio CSV",
  "Sort, filter, clean, dedupe, split, and merge columns in a table":
    "Triez, filtrez, nettoyez, dédoublonnez, scindez et fusionnez les colonnes d’un tableau",
  "CSV Analyzer": "Analyseur CSV",
  "Column types, statistics, missing values, and outliers":
    "Types de colonnes, statistiques, valeurs manquantes et aberrantes",
  "Chart Maker": "Créateur de graphiques",
  "Bar, line, area, scatter, histogram, and pie charts from CSV":
    "Graphiques en barres, courbes, aires, nuages de points, histogrammes et secteurs à partir de CSV",
  "Statistics Calculator": "Calculatrice statistique",
  "Mean, median, mode, deviation, percentiles, and outliers":
    "Moyenne, médiane, mode, écart, centiles et valeurs aberrantes",
  "Mock Data Generator": "Générateur de données fictives",
  "Synthetic users, orders, and more as JSON, CSV, SQL, or TypeScript":
    "Utilisateurs, commandes et plus, fictifs, en JSON, CSV, SQL ou TypeScript",
};
