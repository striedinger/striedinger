import { readStoredValue, writeStoredValue } from "../../../lib/browser-storage";
import { isRecord } from "../../../lib/values";
import { racers } from "./engine/characters";

export interface GridlockSettings {
  readonly muted: boolean;
  readonly name: string;
  readonly racerIndex: number;
  readonly tilt: boolean;
}

const storageKey = "gridlock-settings";

const defaultSettings: GridlockSettings = {
  muted: false,
  name: "",
  racerIndex: 0,
  tilt: false,
};

export function readSettings(): GridlockSettings {
  if (typeof window === "undefined") return defaultSettings;
  try {
    const stored: unknown = JSON.parse(readStoredValue(storageKey) ?? "null");
    if (!isRecord(stored)) return defaultSettings;
    const { muted, name, racerIndex, tilt } = stored;
    return {
      muted: muted === true,
      name: typeof name === "string" ? name.slice(0, 16) : "",
      racerIndex:
        typeof racerIndex === "number" &&
        Number.isInteger(racerIndex) &&
        racerIndex >= 0 &&
        racerIndex < racers.length
          ? racerIndex
          : 0,
      tilt: tilt === true,
    };
  } catch {
    return defaultSettings;
  }
}

export function saveSettings(settings: GridlockSettings): void {
  writeStoredValue(storageKey, JSON.stringify(settings));
}
