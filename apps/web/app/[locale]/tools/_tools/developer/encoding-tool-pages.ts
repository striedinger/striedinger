import type { ToolPageLoaders } from "../tool-page-types";

export const developerEncodingToolPages: ToolPageLoaders = {
  "regex-tester": function loadRegexTester() {
    return import("./regex-tester/regex-tester-page");
  },
  "diff-checker": function loadDiffChecker() {
    return import("./diff-checker/diff-checker-page");
  },
  jwt: function loadJwt() {
    return import("./jwt/jwt-page");
  },
  "id-generator": function loadIdGenerator() {
    return import("./id-generator/id-generator-page");
  },
  base64: function loadBase64() {
    return import("./base64/base64-page");
  },
  "text-encoder": function loadTextEncoder() {
    return import("./text-encoder/text-encoder-page");
  },
  "unicode-inspector": function loadUnicodeInspector() {
    return import("./unicode-inspector/unicode-inspector-page");
  },
  "timestamp-converter": function loadTimestampConverter() {
    return import("./timestamp-converter/timestamp-converter-page");
  },
  "hash-generator": function loadHashGenerator() {
    return import("./hash-generator/hash-generator-page");
  },
  "code-formatter": function loadCodeFormatter() {
    return import("./code-formatter/code-formatter-page");
  },
  "cron-helper": function loadCronHelper() {
    return import("./cron-helper/cron-helper-page");
  },
};
