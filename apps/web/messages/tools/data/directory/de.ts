import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  JSON: "JSON",
  "Validate, format, and explore JSON": "JSON prüfen, formatieren und erkunden",
  "JSON Transformer": "JSON-Umwandler",
  "Minify, sort keys, flatten, unflatten, escape, and unescape JSON":
    "JSON minimieren, Schlüssel sortieren, abflachen, verschachteln, maskieren und demaskieren",
  "JSONPath Tester": "JSONPath-Tester",
  "Query JSON with JSONPath expressions and filters":
    "JSON mit JSONPath-Ausdrücken und Filtern abfragen",
  "JSON Diff": "JSON-Vergleich",
  "Compare two JSON documents, ignoring key order":
    "Zwei JSON-Dokumente unabhängig von der Schlüsselreihenfolge vergleichen",
  "JSON Schema Generator": "JSON-Schema-Generator",
  "Infer a JSON Schema from samples and validate JSON against it":
    "JSON Schema aus Beispielen ableiten und JSON damit prüfen",
  "JSON to TypeScript": "JSON zu TypeScript",
  "Generate TypeScript types from a JSON sample":
    "TypeScript-Typen aus einem JSON-Beispiel erzeugen",
  "Data Converter": "Datenkonverter",
  "Convert between CSV, TSV, JSON, YAML, XML, SQL, and Markdown tables":
    "Zwischen CSV, TSV, JSON, YAML, XML, SQL und Markdown-Tabellen umwandeln",
  "CSV Studio": "CSV-Studio",
  "Sort, filter, clean, dedupe, split, and merge columns in a table":
    "Tabellen sortieren, filtern, bereinigen, entduplizieren und Spalten teilen oder zusammenführen",
  "CSV Analyzer": "CSV-Analyse",
  "Column types, statistics, missing values, and outliers":
    "Spaltentypen, Statistiken, fehlende Werte und Ausreißer",
  "Chart Maker": "Diagramm-Ersteller",
  "Bar, line, area, scatter, histogram, and pie charts from CSV":
    "Balken-, Linien-, Flächen-, Streu-, Histogramm- und Kreisdiagramme aus CSV",
  "Statistics Calculator": "Statistikrechner",
  "Mean, median, mode, deviation, percentiles, and outliers":
    "Mittelwert, Median, Modus, Abweichung, Perzentile und Ausreißer",
  "Mock Data Generator": "Testdaten-Generator",
  "Synthetic users, orders, and more as JSON, CSV, SQL, or TypeScript":
    "Synthetische Nutzer, Bestellungen und mehr als JSON, CSV, SQL oder TypeScript",
};
