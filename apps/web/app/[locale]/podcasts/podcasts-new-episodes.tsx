"use client";
import type * as React from "react";

import { SquareGridFillIcon } from "@workspace/icons/square-grid-fill-icon";
import { use, useEffect } from "react";

import type { NewEpisodes } from "./types";

import { IosContentUnavailable } from "../../../components/ios/ios-content-unavailable";
import { useIosRouter } from "../../../components/ios/ios-navigation-context";
import { EpisodeList } from "./episode-list";
import { EpisodeListSkeleton } from "./episode-list-skeleton";
import { getNewEpisodesHref } from "./podcast-route";
import { usePodcasts } from "./podcasts-context";

interface PodcastsNewEpisodesProps {
  readonly episodes: Promise<NewEpisodes>;
  readonly followedIds: readonly string[];
}

export function PodcastsNewEpisodes({
  episodes,
  followedIds,
}: PodcastsNewEpisodesProps): React.JSX.Element {
  const { messages } = usePodcasts();
  const iosRouter = useIosRouter();
  const { items, showIds } = use(episodes);
  const followedKey = followedIds.join(",");
  const isCurrent = showIds.join(",") === followedKey;

  useEffect(
    function loadEpisodesForFollowedShows() {
      if (isCurrent) return;
      iosRouter.replace(getNewEpisodesHref(followedKey.split(",")));
    },
    [followedKey, iosRouter, isCurrent],
  );

  if (!isCurrent) return <EpisodeListSkeleton label={messages["Loading episodes"]} />;
  if (items.length === 0) {
    return (
      <IosContentUnavailable
        icon={<SquareGridFillIcon />}
        title={messages.New}
        description={messages["New episodes from shows you follow will appear here."]}
      />
    );
  }
  return <EpisodeList items={items} label={messages.New} showsPodcastTitle />;
}
