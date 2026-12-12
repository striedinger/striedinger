"use client";
import type * as React from "react";

import { useParams } from "next/navigation";
import { Suspense } from "react";

import type { PodcastQueueItem, PodcastShow } from "./types";

import { hasText } from "../../../lib/values";
import { findKnownEpisode } from "./podcast-catalog";
import { PodcastEpisodePage } from "./podcast-episode-page";
import { useLibraryEpisode } from "./podcast-library-store";
import { usePodcastPlayerItems } from "./podcast-player-store";
import { readSlugSegmentId } from "./podcast-route";
import { PodcastStackPlaceholder } from "./podcast-stack-placeholder";
import { PodcastStreamedEpisode } from "./podcast-streamed-episode";

interface PodcastEpisodeScreenProps {
  readonly show: Promise<PodcastShow | null>;
}

export function PodcastEpisodeScreen({ show }: PodcastEpisodeScreenProps): React.JSX.Element {
  const params = useParams<{ readonly episode: string; readonly show: string }>();
  const podcastId = readSlugSegmentId(params.show);
  const episodeId = readSlugSegmentId(params.episode);
  const libraryItem = useLibraryEpisode(podcastId, episodeId);
  const player = usePodcastPlayerItems();

  function matchesRoute(item: PodcastQueueItem) {
    return item.podcast.id === podcastId && item.episode.id === episodeId;
  }

  const knownItem =
    hasText(podcastId) && hasText(episodeId)
      ? (findKnownEpisode(podcastId, episodeId) ??
        [...(player.current ? [player.current] : []), ...player.queue].find(
          function findMatchesRoute(entryValue) {
            return matchesRoute(entryValue);
          },
        ) ??
        libraryItem)
      : undefined;

  if (knownItem) {
    return <PodcastEpisodePage item={{ podcast: knownItem.podcast, episode: knownItem.episode }} />;
  }
  return (
    <Suspense fallback={<PodcastStackPlaceholder />}>
      <PodcastStreamedEpisode episodeId={episodeId} show={show} />
    </Suspense>
  );
}
