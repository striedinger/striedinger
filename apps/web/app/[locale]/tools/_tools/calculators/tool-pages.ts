import type { ToolPageLoaders } from "../tool-page-types";

export const calculatorsToolPages: ToolPageLoaders = {
  "unit-converter": function loadUnitConverter() {
    return import("./unit-converter/unit-converter-page");
  },
  "percentage-calculator": function loadPercentageCalculator() {
    return import("./percentage-calculator/percentage-calculator-page");
  },
  "price-calculator": function loadPriceCalculator() {
    return import("./price-calculator/price-calculator-page");
  },
  "tip-calculator": function loadTipCalculator() {
    return import("./tip-calculator/tip-calculator-page");
  },
  "loan-calculator": function loadLoanCalculator() {
    return import("./loan-calculator/loan-calculator-page");
  },
  "investment-calculator": function loadInvestmentCalculator() {
    return import("./investment-calculator/investment-calculator-page");
  },
  "salary-calculator": function loadSalaryCalculator() {
    return import("./salary-calculator/salary-calculator-page");
  },
  "scientific-calculator": function loadScientificCalculator() {
    return import("./scientific-calculator/scientific-calculator-page");
  },
  "math-toolkit": function loadMathToolkit() {
    return import("./math-toolkit/math-toolkit-page");
  },
  "number-converter": function loadNumberConverter() {
    return import("./number-converter/number-converter-page");
  },
  "health-calculator": function loadHealthCalculator() {
    return import("./health-calculator/health-calculator-page");
  },
  "cost-calculator": function loadCostCalculator() {
    return import("./cost-calculator/cost-calculator-page");
  },
};
