import type { HistoryEntry } from "./random-history";

const maximumHistory = 50;

/** Adds a result to the front of the history, dropping the oldest beyond the limit. */
export function prependHistory(entries: readonly HistoryEntry[], value: string, detail: string) {
  return [{ id: crypto.randomUUID(), value, detail }, ...entries].slice(0, maximumHistory);
}
