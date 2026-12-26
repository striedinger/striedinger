import type { MapColorScheme } from "./map-style";

const themes: Readonly<Record<MapColorScheme, string>> = {
  light:
    "[color-scheme:light] [--ios-grouped-cell:#ffffff] [--ios-label:#000000] [--ios-on-tint:#ffffff] [--ios-secondary-background:#f2f2f7] [--ios-secondary-label:rgb(60_60_67/0.6)] [--ios-separator:rgb(60_60_67/0.29)] [--ios-tertiary-fill:rgb(118_118_128/0.12)] [--ios-tertiary-label:rgb(60_60_67/0.3)] [--ios-tint:#0039a6]",
  dark: "[color-scheme:dark] [--ios-grouped-cell:#2c2c2e] [--ios-label:#ffffff] [--ios-on-tint:#000000] [--ios-secondary-background:#1c1c1e] [--ios-secondary-label:rgb(235_235_245/0.6)] [--ios-separator:rgb(84_84_88/0.65)] [--ios-tertiary-fill:rgb(118_118_128/0.24)] [--ios-tertiary-label:rgb(235_235_245/0.3)] [--ios-tint:#4d8dff]",
};

const deviceTheme = "[--ios-on-tint:#ffffff] dark:[--ios-on-tint:#000000]";

export function getMapTheme(scheme: MapColorScheme | null): string {
  return scheme === null ? deviceTheme : themes[scheme];
}
