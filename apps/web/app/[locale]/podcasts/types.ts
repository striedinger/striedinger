import type { TranslationCatalog } from "@workspace/i18n";

import type { messages as englishMessages } from "../../../messages/podcasts/en";

export type PodcastMessages = TranslationCatalog<typeof englishMessages>;

export interface Podcast {
  readonly author: string;
  readonly artworkUrl: string;
  readonly episodeCount?: number | undefined;
  readonly explicit?: boolean;
  readonly genre: string;
  readonly id: string;
  readonly latestReleaseAt?: string | undefined;
  readonly title: string;
  readonly url: string;
}

export interface PodcastEpisode {
  readonly audioUrl: string;
  readonly description: string;
  readonly durationMilliseconds: number;
  readonly id: string;
  readonly publishedAt: string;
  readonly title: string;
}

export interface PodcastProgress {
  readonly durationSeconds: number;
  readonly episode: PodcastEpisode;
  readonly podcast: Podcast;
  readonly positionSeconds: number;
  readonly updatedAt: string;
}

export interface PodcastQueueItem {
  readonly episode: PodcastEpisode;
  readonly podcast: Podcast;
}

export interface PodcastShow {
  readonly episodes: readonly PodcastEpisode[];
  readonly podcast: Podcast;
}

export type PodcastTab = "home" | "new" | "library" | "search";

export interface NewEpisodes {
  readonly items: readonly PodcastQueueItem[];
  readonly showIds: readonly string[];
}

export interface PodcastSearchResults {
  readonly failed: boolean;
  readonly query: string;
  readonly results: readonly Podcast[];
}
