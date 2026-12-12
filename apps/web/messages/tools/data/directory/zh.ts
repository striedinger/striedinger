import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "./en";

export const messages: TranslationCatalog<typeof englishMessages> = {
  JSON: "JSON",
  "Validate, format, and explore JSON": "验证、格式化和浏览 JSON",
  "JSON Transformer": "JSON 转换器",
  "Minify, sort keys, flatten, unflatten, escape, and unescape JSON":
    "压缩、排序键、扁平化、还原、转义和反转义 JSON",
  "JSONPath Tester": "JSONPath 测试器",
  "Query JSON with JSONPath expressions and filters": "用 JSONPath 表达式和过滤器查询 JSON",
  "JSON Diff": "JSON 对比",
  "Compare two JSON documents, ignoring key order": "比较两个 JSON 文档，忽略键的顺序",
  "JSON Schema Generator": "JSON Schema 生成器",
  "Infer a JSON Schema from samples and validate JSON against it":
    "根据样本推断 JSON Schema 并用它验证 JSON",
  "JSON to TypeScript": "JSON 转 TypeScript",
  "Generate TypeScript types from a JSON sample": "根据 JSON 样本生成 TypeScript 类型",
  "Data Converter": "数据转换器",
  "Convert between CSV, TSV, JSON, YAML, XML, SQL, and Markdown tables":
    "在 CSV、TSV、JSON、YAML、XML、SQL 和 Markdown 表格之间转换",
  "CSV Studio": "CSV 工作室",
  "Sort, filter, clean, dedupe, split, and merge columns in a table":
    "对表格排序、筛选、清理、去重，以及拆分和合并列",
  "CSV Analyzer": "CSV 分析器",
  "Column types, statistics, missing values, and outliers": "列类型、统计、缺失值和离群值",
  "Chart Maker": "图表制作",
  "Bar, line, area, scatter, histogram, and pie charts from CSV":
    "从 CSV 生成柱状图、折线图、面积图、散点图、直方图和饼图",
  "Statistics Calculator": "统计计算器",
  "Mean, median, mode, deviation, percentiles, and outliers":
    "平均值、中位数、众数、标准差、百分位数和离群值",
  "Mock Data Generator": "模拟数据生成器",
  "Synthetic users, orders, and more as JSON, CSV, SQL, or TypeScript":
    "以 JSON、CSV、SQL 或 TypeScript 生成合成的用户、订单等数据",
};
