"use client";
import type * as React from "react";

import type { IosMenuAction } from "../../../components/ios/ios-menu";
import type { PodcastQueueItem } from "./types";

import { EpisodeRow } from "./episode-row";
import { usePlayingEpisode } from "./podcast-player-store";

interface EpisodeListProps {
  readonly getExtraActions?: (item: PodcastQueueItem) => readonly IosMenuAction[];
  readonly items: readonly PodcastQueueItem[];
  readonly label: string;
  readonly showsGoToShow?: boolean;
  readonly showsPodcastTitle?: boolean;
}

export function EpisodeList({
  getExtraActions,
  items,
  label,
  showsGoToShow,
  showsPodcastTitle = false,
}: EpisodeListProps): React.JSX.Element {
  const { currentEpisodeId, isPlaying } = usePlayingEpisode();

  return (
    <ul aria-label={label} className="m-0 flex list-none flex-col p-0 pl-4">
      {items.map(function renderEpisode(item) {
        const isCurrent = currentEpisodeId === item.episode.id;
        return (
          <EpisodeRow
            key={item.episode.id}
            item={item}
            isCurrent={isCurrent}
            isPlaying={isCurrent && isPlaying}
            extraActions={getExtraActions?.(item)}
            showsGoToShow={showsGoToShow}
            showsPodcastTitle={showsPodcastTitle}
          />
        );
      })}
    </ul>
  );
}
