import type { NewEpisodes, PodcastSearchResults, PodcastShow } from "./types";

import { getPodcastShow, searchPodcastCatalog } from "../../../lib/podcasts/apple-podcasts";
import { hasText } from "../../../lib/values";
import {
  normalizeFollowedIds,
  normalizePodcastId,
  normalizeSearchQuery,
  readSlugSegmentId,
} from "./podcast-route";

const maximumNewEpisodes = 60;

async function loadPodcastShow(showId: string): Promise<PodcastShow | null> {
  const podcastId = normalizePodcastId(showId);
  if (!hasText(podcastId)) return null;
  try {
    const [podcast, episodes] = await getPodcastShow(podcastId);
    return podcast ? { podcast, episodes } : null;
  } catch {
    return null;
  }
}

export function loadPodcastShowForSegment(segment: string) {
  const podcastId = readSlugSegmentId(segment);
  return hasText(podcastId) ? loadPodcastShow(podcastId) : Promise.resolve(null);
}

export async function loadSearchResults(query: string | null): Promise<PodcastSearchResults> {
  const normalizedQuery = normalizeSearchQuery(query);
  if (!normalizedQuery) return { failed: false, query: "", results: [] };
  try {
    return {
      failed: false,
      query: normalizedQuery,
      results: await searchPodcastCatalog(normalizedQuery),
    };
  } catch {
    return { failed: true, query: normalizedQuery, results: [] };
  }
}

export async function loadNewEpisodes(showIdList: string | null): Promise<NewEpisodes> {
  const showIds = normalizeFollowedIds((showIdList ?? "").split(","));
  if (showIds.length === 0) return { items: [], showIds };
  const shows = await Promise.all(
    showIds.map(function mapLoadPodcastShow(entryValue) {
      return loadPodcastShow(entryValue);
    }),
  );
  const items = shows
    .flatMap(function createItems(show) {
      return show
        ? show.episodes.slice(0, 6).map(function createItem(episode) {
            return { podcast: show.podcast, episode };
          })
        : [];
    })
    .toSorted(function compareNewest(
      first: { readonly episode: { readonly publishedAt: string } },
      second: { readonly episode: { readonly publishedAt: string } },
    ) {
      return Date.parse(second.episode.publishedAt) - Date.parse(first.episode.publishedAt);
    })
    .slice(0, maximumNewEpisodes);
  return { items, showIds };
}
