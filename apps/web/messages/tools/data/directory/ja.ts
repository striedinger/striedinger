import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  JSON: "JSON",
  "Validate, format, and explore JSON": "JSON の検証、整形、閲覧",
  "JSON Transformer": "JSON 変換",
  "Minify, sort keys, flatten, unflatten, escape, and unescape JSON":
    "JSON の圧縮、キー並べ替え、平坦化、復元、エスケープ、解除",
  "JSONPath Tester": "JSONPath テスター",
  "Query JSON with JSONPath expressions and filters": "JSONPath の式とフィルタで JSON を検索",
  "JSON Diff": "JSON 差分",
  "Compare two JSON documents, ignoring key order": "キーの順序を無視して 2 つの JSON を比較",
  "JSON Schema Generator": "JSON Schema ジェネレーター",
  "Infer a JSON Schema from samples and validate JSON against it":
    "サンプルから JSON Schema を推定し、JSON を検証",
  "JSON to TypeScript": "JSON から TypeScript",
  "Generate TypeScript types from a JSON sample": "JSON サンプルから TypeScript の型を生成",
  "Data Converter": "データ変換",
  "Convert between CSV, TSV, JSON, YAML, XML, SQL, and Markdown tables":
    "CSV、TSV、JSON、YAML、XML、SQL、Markdown の表を相互変換",
  "CSV Studio": "CSV スタジオ",
  "Sort, filter, clean, dedupe, split, and merge columns in a table":
    "表の並べ替え、絞り込み、整理、重複削除、列の分割と結合",
  "CSV Analyzer": "CSV アナライザー",
  "Column types, statistics, missing values, and outliers": "列の型、統計、欠損値、外れ値",
  "Chart Maker": "グラフ作成",
  "Bar, line, area, scatter, histogram, and pie charts from CSV":
    "CSV から棒、折れ線、面、散布図、ヒストグラム、円グラフを作成",
  "Statistics Calculator": "統計計算機",
  "Mean, median, mode, deviation, percentiles, and outliers":
    "平均、中央値、最頻値、偏差、パーセンタイル、外れ値",
  "Mock Data Generator": "ダミーデータ生成",
  "Synthetic users, orders, and more as JSON, CSV, SQL, or TypeScript":
    "ユーザーや注文などの架空データを JSON、CSV、SQL、TypeScript で生成",
};
