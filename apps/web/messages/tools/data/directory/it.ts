import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  JSON: "JSON",
  "Validate, format, and explore JSON": "Convalida, formatta ed esplora JSON",
  "JSON Transformer": "Trasformatore JSON",
  "Minify, sort keys, flatten, unflatten, escape, and unescape JSON":
    "Minimizza, ordina chiavi, appiattisci, ricostruisci ed esegui escape di JSON",
  "JSONPath Tester": "Tester JSONPath",
  "Query JSON with JSONPath expressions and filters":
    "Interroga JSON con espressioni e filtri JSONPath",
  "JSON Diff": "Confronto JSON",
  "Compare two JSON documents, ignoring key order":
    "Confronta due documenti JSON ignorando l’ordine delle chiavi",
  "JSON Schema Generator": "Generatore di JSON Schema",
  "Infer a JSON Schema from samples and validate JSON against it":
    "Deduci uno JSON Schema da campioni e convalida JSON con esso",
  "JSON to TypeScript": "Da JSON a TypeScript",
  "Generate TypeScript types from a JSON sample": "Genera tipi TypeScript da un campione JSON",
  "Data Converter": "Convertitore di dati",
  "Convert between CSV, TSV, JSON, YAML, XML, SQL, and Markdown tables":
    "Converti tra CSV, TSV, JSON, YAML, XML, SQL e tabelle Markdown",
  "CSV Studio": "Studio CSV",
  "Sort, filter, clean, dedupe, split, and merge columns in a table":
    "Ordina, filtra, pulisci, deduplica, dividi e unisci colonne di una tabella",
  "CSV Analyzer": "Analizzatore CSV",
  "Column types, statistics, missing values, and outliers":
    "Tipi di colonna, statistiche, valori mancanti e anomali",
  "Chart Maker": "Crea grafici",
  "Bar, line, area, scatter, histogram, and pie charts from CSV":
    "Grafici a barre, linee, area, dispersione, istogramma e torta da CSV",
  "Statistics Calculator": "Calcolatrice statistica",
  "Mean, median, mode, deviation, percentiles, and outliers":
    "Media, mediana, moda, deviazione, percentili e valori anomali",
  "Mock Data Generator": "Generatore di dati fittizi",
  "Synthetic users, orders, and more as JSON, CSV, SQL, or TypeScript":
    "Utenti, ordini e altro, sintetici, in JSON, CSV, SQL o TypeScript",
};
