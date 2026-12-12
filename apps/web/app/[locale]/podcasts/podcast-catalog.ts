import type { Podcast, PodcastQueueItem } from "./types";

const knownPodcasts = new Map<string, Podcast>();
const knownEpisodes = new Map<string, PodcastQueueItem>();

export function rememberPodcast(podcast: Podcast) {
  knownPodcasts.set(podcast.id, podcast);
}

export function rememberEpisode(item: PodcastQueueItem) {
  rememberPodcast(item.podcast);
  knownEpisodes.set(item.episode.id, item);
}

export function findKnownPodcast(podcastId: string) {
  return knownPodcasts.get(podcastId) ?? null;
}

export function findKnownEpisode(podcastId: string, episodeId: string) {
  const item = knownEpisodes.get(episodeId);
  return item?.podcast.id === podcastId ? item : null;
}
