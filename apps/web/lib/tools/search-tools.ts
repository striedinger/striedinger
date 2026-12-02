import type { ToolCatalogEntry } from "./tool-catalog-types";

/** Folds case and accents so "resume" finds "Résumé" and "pdf" finds "PDF". */
function normalizeSearchText(text: string) {
  return text.normalize("NFKD").replaceAll(/\p{M}/gu, "").toLocaleLowerCase();
}

/**
 * Finds the tools whose translated or English name, description, or keywords contain every
 * word of the query, best matches first: names before keywords before descriptions.
 */
export function searchTools(
  tools: readonly ToolCatalogEntry[],
  query: string,
  directory: Readonly<Record<string, string>>,
) {
  const terms = normalizeSearchText(query).split(/\s+/).filter(Boolean);
  if (terms.length === 0) return [];
  const seen = new Set<string>();
  const scored: { entry: ToolCatalogEntry; score: number }[] = [];

  for (const entry of tools) {
    if (seen.has(entry.slug)) continue;
    seen.add(entry.slug);
    const name = normalizeSearchText(`${directory[entry.name] ?? ""} ${entry.name}`);
    const keywords = normalizeSearchText(entry.keywords.join(" "));
    const description = normalizeSearchText(
      `${directory[entry.description] ?? ""} ${entry.description}`,
    );
    let score = 0;
    for (const term of terms) {
      if (name.startsWith(term)) score += 4;
      else if (name.includes(term)) score += 3;
      else if (keywords.includes(term)) score += 2;
      else if (description.includes(term)) score += 1;
      else {
        score = 0;
        break;
      }
    }
    if (score > 0) scored.push({ entry, score });
  }

  return scored
    .toSorted(function rankMatches(first, second) {
      return second.score - first.score;
    })
    .map(function selectEntry(match) {
      return match.entry;
    });
}
