/** Whether every word of a search query appears in at least one of the texts, ignoring case. */
export function matchesQuery(query: string, texts: readonly string[]) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = texts.join("\n").toLowerCase();
  return words.every(function isFound(word) {
    return haystack.includes(word);
  });
}
