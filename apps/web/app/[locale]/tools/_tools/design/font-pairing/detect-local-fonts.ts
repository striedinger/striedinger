import { commonFontFamilies } from "./font-pairing";

const genericFamilies = ["monospace", "serif", "sans-serif"] as const;
const sampleText = "mmmmmmmmmmlli1WQ@#";
const noFamilies: readonly string[] = [];
let detectedFamilies: readonly string[] | undefined;

function detectFamilies() {
  const context = document.createElement("canvas").getContext("2d");
  if (!context) return noFamilies;
  function measure(family: string) {
    if (!context) return 0;
    context.font = `72px ${family}`;
    return context.measureText(sampleText).width;
  }
  const baseWidths = genericFamilies.map(measure);
  return commonFontFamilies.filter(function isInstalled(family) {
    return genericFamilies.some(function differsFromFallback(generic, index) {
      return measure(`"${family}", ${generic}`) !== baseWidths[index];
    });
  });
}

/** Common font families installed on this device, measured once against generic fallbacks. */
export function getDetectedFamilies() {
  detectedFamilies ??= detectFamilies();
  return detectedFamilies;
}

export function getNoDetectedFamilies() {
  return noFamilies;
}

export function subscribeToNothing() {
  return function unsubscribe() {};
}
