"use client";
import type * as React from "react";

import { useParams } from "next/navigation";
import { Suspense } from "react";

import type { PodcastShow } from "./types";

import { hasText } from "../../../lib/values";
import { findKnownPodcast } from "./podcast-catalog";
import { useFollowedPodcasts } from "./podcast-library-store";
import { readSlugSegmentId } from "./podcast-route";
import { PodcastShowPage } from "./podcast-show-page";
import { PodcastStackPlaceholder } from "./podcast-stack-placeholder";
import { PodcastStreamedShow } from "./podcast-streamed-show";

interface PodcastShowScreenProps {
  readonly show: Promise<PodcastShow | null>;
}

export function PodcastShowScreen({ show }: PodcastShowScreenProps): React.JSX.Element {
  const podcastId = readSlugSegmentId(useParams<{ readonly show: string }>().show);
  const followedPodcasts = useFollowedPodcasts();
  const knownPodcast = hasText(podcastId)
    ? (findKnownPodcast(podcastId) ??
      followedPodcasts.find(function matchesShow(podcast) {
        return podcast.id === podcastId;
      }))
    : undefined;

  if (knownPodcast) return <PodcastShowPage podcast={knownPodcast} show={show} />;
  return (
    <Suspense fallback={<PodcastStackPlaceholder />}>
      <PodcastStreamedShow show={show} />
    </Suspense>
  );
}
