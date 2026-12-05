import type { ToolPageLoaders } from "../tool-page-types";

export const dataToolPages: ToolPageLoaders = {
  "json-transform": function loadJsonTransform() {
    return import("./json-transform/json-transform-page");
  },
  "json-path": function loadJsonPath() {
    return import("./json-path/json-path-page");
  },
  "json-diff": function loadJsonDiff() {
    return import("./json-diff/json-diff-page");
  },
  "json-schema": function loadJsonSchema() {
    return import("./json-schema/json-schema-page");
  },
  "json-to-typescript": function loadJsonToTypescript() {
    return import("./json-to-typescript/json-to-typescript-page");
  },
  "data-converter": function loadDataConverter() {
    return import("./data-converter/data-converter-page");
  },
  "csv-studio": function loadCsvStudio() {
    return import("./csv-studio/csv-studio-page");
  },
  "csv-analyzer": function loadCsvAnalyzer() {
    return import("./csv-analyzer/csv-analyzer-page");
  },
  "csv-chart": function loadCsvChart() {
    return import("./csv-chart/csv-chart-page");
  },
  "statistics-calculator": function loadStatisticsCalculator() {
    return import("./statistics-calculator/statistics-calculator-page");
  },
  "mock-data-generator": function loadMockDataGenerator() {
    return import("./mock-data-generator/mock-data-generator-page");
  },
};
