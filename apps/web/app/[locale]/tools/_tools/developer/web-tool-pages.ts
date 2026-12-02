import type { ToolPageLoaders } from "../tool-page-types";

export const developerWebToolPages: ToolPageLoaders = {
  "chmod-calculator": function loadChmodCalculator() {
    return import("./chmod-calculator/chmod-calculator-page");
  },
  "code-playground": function loadCodePlayground() {
    return import("./code-playground/code-playground-page");
  },
  "code-to-image": function loadCodeToImage() {
    return import("./code-to-image/code-to-image-page");
  },
  "dev-reference": function loadDevReference() {
    return import("./dev-reference/dev-reference-page");
  },
  "git-toolkit": function loadGitToolkit() {
    return import("./git-toolkit/git-toolkit-page");
  },
  "http-request": function loadHttpRequest() {
    return import("./http-request/http-request-page");
  },
  "ip-calculator": function loadIpCalculator() {
    return import("./ip-calculator/ip-calculator-page");
  },
  "keyboard-tester": function loadKeyboardTester() {
    return import("./keyboard-tester/keyboard-tester-page");
  },
  "number-base-converter": function loadNumberBaseConverter() {
    return import("./number-base-converter/number-base-converter-page");
  },
  "semver-calculator": function loadSemverCalculator() {
    return import("./semver-calculator/semver-calculator-page");
  },
  "url-toolkit": function loadUrlToolkit() {
    return import("./url-toolkit/url-toolkit-page");
  },
  "user-agent-parser": function loadUserAgentParser() {
    return import("./user-agent-parser/user-agent-parser-page");
  },
};
