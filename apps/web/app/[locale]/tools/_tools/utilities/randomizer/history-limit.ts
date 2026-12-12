import type { HistoryEntry } from "./random-history";

const maximumHistory = 50;

export function prependHistory(entries: readonly HistoryEntry[], value: string, detail: string) {
  return [{ id: crypto.randomUUID(), value, detail }, ...entries].slice(0, maximumHistory);
}
