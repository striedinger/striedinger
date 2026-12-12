import { cacheLife, cacheTag } from "next/cache";
import "server-only";
import { z } from "zod";

import type { Podcast, PodcastEpisode } from "../../app/[locale]/podcasts/types";

import { safeHttpsUrl, safeHttpUrl } from "./safe-url";

const appleSearchBaseUrl = "https://itunes.apple.com";
const appleChartsUrl =
  "https://rss.marketingtools.apple.com/api/v2/us/podcasts/top/20/podcasts.json";

const chartResponse = z.object({
  feed: z
    .object({
      results: z
        .array(
          z.looseObject({
            genres: z.array(z.looseObject({ name: z.unknown().optional() })).optional(),
            artistName: z.unknown().optional(),
            artworkUrl100: z.unknown().optional(),
            id: z.unknown().optional(),
            name: z.unknown().optional(),
            url: z.unknown().optional(),
          }),
        )
        .optional(),
    })
    .optional(),
});
const searchResponse = z.object({ results: z.array(z.record(z.string(), z.unknown())).optional() });
interface AppleSearchResult {
  readonly artistName?: unknown;
  readonly artworkUrl100?: unknown;
  readonly artworkUrl600?: unknown;
  readonly collectionId?: unknown;
  readonly collectionName?: unknown;
  readonly collectionViewUrl?: unknown;
  readonly contentAdvisoryRating?: unknown;
  readonly description?: unknown;
  readonly episodeContentType?: unknown;
  readonly episodeUrl?: unknown;
  readonly kind?: unknown;
  readonly primaryGenreName?: unknown;
  readonly releaseDate?: unknown;
  readonly shortDescription?: unknown;
  readonly trackId?: unknown;
  readonly trackCount?: unknown;
  readonly trackName?: unknown;
  readonly trackTimeMillis?: unknown;
  readonly wrapperType?: unknown;
}

export function getPopularPodcasts(): Promise<Podcast[]> {
  return loadPopularPodcasts();
}

async function loadPopularPodcasts(): Promise<Podcast[]> {
  "use cache";
  cacheTag("podcast-charts");

  const payload = await fetchChart().catch(function useUnavailableChart() {
    return null;
  });
  cacheLife(
    payload
      ? { stale: 300, revalidate: 3_600, expire: 86_400 }
      : { stale: 30, revalidate: 60, expire: 300 },
  );
  return (payload?.feed?.results ?? []).flatMap(function mapChartPodcast(result: {
    readonly artistName?: unknown;
    readonly artworkUrl100?: unknown;
    readonly url?: unknown;
    readonly id?: unknown;
    readonly name?: unknown;
    readonly genres?: readonly { readonly name?: unknown }[] | undefined;
  }) {
    const id = stringValue(result.id);
    const title = stringValue(result.name);
    const author = stringValue(result.artistName);
    const artworkUrl = safeHttpsUrl(upgradeArtwork(stringValue(result.artworkUrl100)));
    const url = safeHttpsUrl(stringValue(result.url));
    if (!id || !title || !author || !artworkUrl || !url) return [];
    return [{ id, title, author, artworkUrl, url, genre: stringValue(result.genres?.[0]?.name) }];
  });
}

async function fetchChart(): Promise<z.infer<typeof chartResponse>> {
  const response = await fetch(appleChartsUrl, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error("Podcast chart request failed");
  return chartResponse.parse(await response.json());
}

export function searchPodcastCatalog(query: string): Promise<Podcast[]> {
  const normalizedQuery = query.trim().replaceAll(/\s+/gu, " ").toLocaleLowerCase().slice(0, 80);
  if (normalizedQuery.length < 2) return Promise.resolve([]);
  return loadPodcastCatalog({ query: normalizedQuery });
}

async function loadPodcastCatalog({ query }: { readonly query: string }): Promise<Podcast[]> {
  "use cache";
  cacheLife({ stale: 300, revalidate: 3_600, expire: 86_400 });
  cacheTag("podcast-search", `podcast-search:${query}`);

  const parameters = new URLSearchParams({
    country: "us",
    entity: "podcast",
    explicit: "Yes",
    limit: "24",
    media: "podcast",
    term: query,
  });
  const response = await fetch(`${appleSearchBaseUrl}/search?${parameters}`, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error("Podcast search request failed");
  const payload = searchResponse.parse(await response.json());
  return (payload.results ?? []).flatMap(function flatMapMapSearchPodcast(
    entryValue: Readonly<Record<string, unknown>>,
  ) {
    return mapSearchPodcast(entryValue);
  });
}

export function getPodcastShow(podcastId: string): Promise<[Podcast | null, PodcastEpisode[]]> {
  return loadPodcastShow({ podcastId });
}

async function loadPodcastShow({
  podcastId,
}: {
  readonly podcastId: string;
}): Promise<[Podcast | null, PodcastEpisode[]]> {
  "use cache";
  cacheLife({ stale: 300, revalidate: 900, expire: 3_600 });
  cacheTag("podcast-shows", `podcast-show:${podcastId}`);

  const parameters = new URLSearchParams({
    entity: "podcastEpisode",
    id: podcastId,
    limit: "21",
  });
  const response = await fetch(`${appleSearchBaseUrl}/lookup?${parameters}`, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw new Error("Podcast episode request failed");
  const payload = searchResponse.parse(await response.json());
  const results = payload.results ?? [];
  return [
    results.flatMap(function flatMapMapSearchPodcast(
      entryValue: Readonly<Record<string, unknown>>,
    ) {
      return mapSearchPodcast(entryValue);
    })[0] ?? null,
    results
      .flatMap(function flatMapMapEpisode(entryValue: Readonly<Record<string, unknown>>) {
        return mapEpisode(entryValue);
      })
      .slice(0, 20),
  ];
}

function mapSearchPodcast(result: AppleSearchResult): Podcast[] {
  if (result.kind !== "podcast") return [];
  const id = numberString(result.collectionId);
  const title = stringValue(result.collectionName);
  const author = stringValue(result.artistName);
  const artworkUrl = safeHttpsUrl(
    upgradeArtwork(stringValue(result.artworkUrl600) || stringValue(result.artworkUrl100)),
  );
  const url = safeHttpsUrl(stringValue(result.collectionViewUrl));
  if (!id || !title || !author || !artworkUrl || !url) return [];
  return [
    {
      id,
      title: title.slice(0, 200),
      author: author.slice(0, 160),
      artworkUrl,
      url,
      genre: stringValue(result.primaryGenreName).slice(0, 80),
      episodeCount: positiveInteger(result.trackCount),
      explicit: stringValue(result.contentAdvisoryRating).toLowerCase() === "explicit",
      latestReleaseAt: validDate(stringValue(result.releaseDate))
        ? stringValue(result.releaseDate)
        : undefined,
    },
  ];
}

function mapEpisode(result: AppleSearchResult): PodcastEpisode[] {
  if (result.wrapperType !== "podcastEpisode" || result.episodeContentType !== "audio") return [];
  const id = numberString(result.trackId);
  const title = stringValue(result.trackName);
  const audioUrl = safeHttpUrl(stringValue(result.episodeUrl));
  const publishedAt = stringValue(result.releaseDate);
  if (!id || !title || !audioUrl || !validDate(publishedAt)) return [];
  return [
    {
      id,
      title: title.slice(0, 240),
      audioUrl,
      publishedAt,
      durationMilliseconds:
        typeof result.trackTimeMillis === "number" && Number.isFinite(result.trackTimeMillis)
          ? Math.max(0, result.trackTimeMillis)
          : 0,
      description: (stringValue(result.shortDescription) || stringValue(result.description)).slice(
        0,
        600,
      ),
    },
  ];
}

function upgradeArtwork(url: string) {
  return url.replace(/\/\d+x\d+bb\.(jpg|jpeg|png)$/iu, "/600x600bb.$1");
}

function stringValue(value: unknown) {
  return typeof value === "string" ? value.trim() : "";
}

function numberString(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) ? String(value) : "";
}

function positiveInteger(value: unknown) {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : undefined;
}

function validDate(value: string) {
  return value.length <= 40 && Number.isFinite(Date.parse(value));
}
