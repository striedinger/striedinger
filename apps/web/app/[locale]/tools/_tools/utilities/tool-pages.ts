import type { ToolPageLoaders } from "../tool-page-types";

export const utilitiesToolPages: ToolPageLoaders = {
  "date-calculator": function loadDateCalculator() {
    return import("./date-calculator/date-calculator-page");
  },
  "time-calculator": function loadTimeCalculator() {
    return import("./time-calculator/time-calculator-page");
  },
  "world-clock": function loadWorldClock() {
    return import("./world-clock/world-clock-page");
  },
  timers: function loadTimers() {
    return import("./timers/timers-page");
  },
  "qr-generator": function loadQrGenerator() {
    return import("./qr-generator/qr-generator-page");
  },
  "qr-scanner": function loadQrScanner() {
    return import("./qr-scanner/qr-scanner-page");
  },
  "barcode-generator": function loadBarcodeGenerator() {
    return import("./barcode-generator/barcode-generator-page");
  },
  randomizer: function loadRandomizer() {
    return import("./randomizer/randomizer-page");
  },
};
