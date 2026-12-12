import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  JSON: "JSON",
  "Validate, format, and explore JSON": "Valida, formatea y explora JSON",
  "JSON Transformer": "Transformador JSON",
  "Minify, sort keys, flatten, unflatten, escape, and unescape JSON":
    "Minifica, ordena claves, aplana, desaplana, escapa y desescapa JSON",
  "JSONPath Tester": "Probador de JSONPath",
  "Query JSON with JSONPath expressions and filters":
    "Consulta JSON con expresiones y filtros JSONPath",
  "JSON Diff": "Comparador JSON",
  "Compare two JSON documents, ignoring key order":
    "Compara dos documentos JSON sin importar el orden de las claves",
  "JSON Schema Generator": "Generador de JSON Schema",
  "Infer a JSON Schema from samples and validate JSON against it":
    "Infiere un JSON Schema a partir de muestras y valida JSON con él",
  "JSON to TypeScript": "JSON a TypeScript",
  "Generate TypeScript types from a JSON sample":
    "Genera tipos de TypeScript a partir de una muestra JSON",
  "Data Converter": "Conversor de datos",
  "Convert between CSV, TSV, JSON, YAML, XML, SQL, and Markdown tables":
    "Convierte entre CSV, TSV, JSON, YAML, XML, SQL y tablas Markdown",
  "CSV Studio": "Estudio CSV",
  "Sort, filter, clean, dedupe, split, and merge columns in a table":
    "Ordena, filtra, limpia, quita duplicados, divide y combina columnas de una tabla",
  "CSV Analyzer": "Analizador CSV",
  "Column types, statistics, missing values, and outliers":
    "Tipos de columna, estadísticas, valores faltantes y atípicos",
  "Chart Maker": "Creador de gráficos",
  "Bar, line, area, scatter, histogram, and pie charts from CSV":
    "Gráficos de barras, líneas, área, dispersión, histograma y circulares desde CSV",
  "Statistics Calculator": "Calculadora estadística",
  "Mean, median, mode, deviation, percentiles, and outliers":
    "Media, mediana, moda, desviación, percentiles y valores atípicos",
  "Mock Data Generator": "Generador de datos de prueba",
  "Synthetic users, orders, and more as JSON, CSV, SQL, or TypeScript":
    "Usuarios, pedidos y más, sintéticos, en JSON, CSV, SQL o TypeScript",
};
