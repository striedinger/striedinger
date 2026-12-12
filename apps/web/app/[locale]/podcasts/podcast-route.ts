import type { Podcast, PodcastEpisode, PodcastTab } from "./types";

import { hasText } from "../../../lib/values";

export type LibraryView = "shows" | "saved" | "recent";

export interface PodcastRoute {
  readonly episodeId: string | null;
  readonly libraryView: LibraryView | null;
  readonly podcastId: string | null;
  readonly tab: PodcastTab | null;
}

export const libraryViews: readonly LibraryView[] = ["shows", "saved", "recent"];

const basePath = "/podcasts";
const maximumFollowedIds = 20;
const tabRoots: Record<Exclude<PodcastTab, "new">, string> = {
  home: basePath,
  library: `${basePath}/library`,
  search: `${basePath}/search`,
};

export function normalizePodcastId(value: string | null | undefined) {
  const normalizedValue = value?.trim() ?? "";
  return /^\d{1,20}$/u.test(normalizedValue) ? normalizedValue : null;
}

export function isLibraryView(value: string | null | undefined): value is LibraryView {
  return libraryViews.some(function matches(view) {
    return view === value;
  });
}

export function normalizeFollowedIds(ids: readonly string[]) {
  const validIds = ids.flatMap(function keepValidId(id) {
    const normalizedId = normalizePodcastId(id);
    return hasText(normalizedId) ? [normalizedId] : [];
  });
  return Array.from(new Set(validIds)).toSorted().slice(0, maximumFollowedIds);
}

export function normalizeSearchQuery(value: string | null | undefined) {
  const normalizedValue = value?.trim().replaceAll(/\s+/gu, " ").slice(0, 80) ?? "";
  return normalizedValue.length >= 2 ? normalizedValue : "";
}

export function readSearchParameter(value: string | readonly string[] | undefined) {
  return (typeof value === "string" ? value : value?.[0]) ?? null;
}

export function getTabHref(tab: Exclude<PodcastTab, "new">) {
  return tabRoots[tab];
}

export function getNewEpisodesHref(followedIds: readonly string[]) {
  const ids = normalizeFollowedIds(followedIds);
  return ids.length > 0 ? `${basePath}/new?shows=${ids.join(",")}` : `${basePath}/new`;
}

export function getLibraryViewHref(view: LibraryView) {
  return `${tabRoots.library}/${view}`;
}

export function getSearchHref(query: string) {
  const normalizedQuery = normalizeSearchQuery(query);
  return normalizedQuery
    ? `${tabRoots.search}?${new URLSearchParams({ q: normalizedQuery })}`
    : tabRoots.search;
}

function createSlugSegment(title: string, id: string) {
  const slug = title
    .normalize("NFKD")
    .replaceAll(/[\u0300-\u036F]/gu, "")
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/gu, "-")
    .slice(0, 60)
    .replaceAll(/^-+|-+$/gu, "");
  return slug ? `${slug}-${id}` : id;
}

export function readSlugSegmentId(segment: string | null | undefined) {
  return normalizePodcastId(/(?:^|-)(\d{1,20})$/u.exec(segment ?? "")?.[1]);
}

export function getShowHref(podcast: Pick<Podcast, "id" | "title">): `/${string}` {
  return `${basePath}/${createSlugSegment(podcast.title, podcast.id)}`;
}

export function getEpisodeHref(item: {
  readonly episode: Pick<PodcastEpisode, "id" | "title">;
  readonly podcast: Pick<Podcast, "id" | "title">;
}): `/${string}` {
  return `${getShowHref(item.podcast)}/${createSlugSegment(item.episode.title, item.episode.id)}`;
}

export function parsePodcastSegments(segments: readonly string[]): PodcastRoute {
  const [first, second] = segments;
  const route: PodcastRoute = { episodeId: null, libraryView: null, podcastId: null, tab: null };
  if (first === undefined) return { ...route, tab: "home" };
  if (first === "new" || first === "search") return { ...route, tab: first };
  if (first === "library") {
    return { ...route, libraryView: isLibraryView(second) ? second : null, tab: "library" };
  }
  const podcastId = readSlugSegmentId(first);
  return { ...route, episodeId: hasText(podcastId) ? readSlugSegmentId(second) : null, podcastId };
}

function readPodcastSegments(pathname: string) {
  const segments = pathname.split("/").filter(Boolean);
  return segments.slice(segments.indexOf("podcasts") + 1);
}

export function getPodcastPathDepth(pathname: string) {
  const route = parsePodcastSegments(readPodcastSegments(pathname));
  if (hasText(route.episodeId)) return 3;
  if (hasText(route.podcastId)) return 2;
  return route.libraryView ? 1 : 0;
}

export function getPodcastPathScope(pathname: string) {
  return parsePodcastSegments(readPodcastSegments(pathname)).tab;
}
