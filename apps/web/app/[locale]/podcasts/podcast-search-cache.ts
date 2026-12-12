import type { PodcastSearchResults } from "./types";

let latestResults: PodcastSearchResults | null = null;

export function rememberSearchResults(results: PodcastSearchResults) {
  latestResults = results;
}

export function readLatestSearchResults() {
  return latestResults;
}
