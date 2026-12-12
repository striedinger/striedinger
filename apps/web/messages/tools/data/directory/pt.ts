import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  JSON: "JSON",
  "Validate, format, and explore JSON": "Valide, formate e explore JSON",
  "JSON Transformer": "Transformador JSON",
  "Minify, sort keys, flatten, unflatten, escape, and unescape JSON":
    "Minifique, ordene chaves, achate, desachate, escape e desescape JSON",
  "JSONPath Tester": "Testador de JSONPath",
  "Query JSON with JSONPath expressions and filters":
    "Consulte JSON com expressões e filtros JSONPath",
  "JSON Diff": "Comparador JSON",
  "Compare two JSON documents, ignoring key order":
    "Compare dois documentos JSON ignorando a ordem das chaves",
  "JSON Schema Generator": "Gerador de JSON Schema",
  "Infer a JSON Schema from samples and validate JSON against it":
    "Infira um JSON Schema a partir de amostras e valide JSON com ele",
  "JSON to TypeScript": "JSON para TypeScript",
  "Generate TypeScript types from a JSON sample":
    "Gere tipos TypeScript a partir de uma amostra JSON",
  "Data Converter": "Conversor de dados",
  "Convert between CSV, TSV, JSON, YAML, XML, SQL, and Markdown tables":
    "Converta entre CSV, TSV, JSON, YAML, XML, SQL e tabelas Markdown",
  "CSV Studio": "Estúdio CSV",
  "Sort, filter, clean, dedupe, split, and merge columns in a table":
    "Ordene, filtre, limpe, remova duplicados, divida e mescle colunas de uma tabela",
  "CSV Analyzer": "Analisador CSV",
  "Column types, statistics, missing values, and outliers":
    "Tipos de coluna, estatísticas, valores ausentes e atípicos",
  "Chart Maker": "Criador de gráficos",
  "Bar, line, area, scatter, histogram, and pie charts from CSV":
    "Gráficos de barras, linhas, área, dispersão, histograma e pizza a partir de CSV",
  "Statistics Calculator": "Calculadora estatística",
  "Mean, median, mode, deviation, percentiles, and outliers":
    "Média, mediana, moda, desvio, percentis e valores atípicos",
  "Mock Data Generator": "Gerador de dados fictícios",
  "Synthetic users, orders, and more as JSON, CSV, SQL, or TypeScript":
    "Usuários, pedidos e mais, sintéticos, em JSON, CSV, SQL ou TypeScript",
};
