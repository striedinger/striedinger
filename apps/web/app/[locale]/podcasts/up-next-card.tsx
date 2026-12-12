"use client";
import type * as React from "react";

import { EllipsisIcon } from "@workspace/icons/ellipsis-icon";
import { PauseFillIcon } from "@workspace/icons/pause-fill-icon";
import { PlayFillIcon } from "@workspace/icons/play-fill-icon";
import { Text } from "@workspace/ui/components/text";

import type { IosMenuAction } from "../../../components/ios/ios-menu";
import type { PodcastProgress, PodcastQueueItem } from "./types";

import { IosContextMenu } from "../../../components/ios/ios-context-menu";
import { IosMenu } from "../../../components/ios/ios-menu";
import { hasText } from "../../../lib/values";
import { PodcastArtwork } from "./podcast-artwork";
import { formatEpisodeDate, formatListeningDuration } from "./podcast-format";
import { PodcastLink } from "./podcast-link";
import { playEpisode, togglePlayback } from "./podcast-player-store";
import { getEpisodeDurationSeconds } from "./podcast-progress";
import { usePodcasts } from "./podcasts-context";
import { useArtworkColor } from "./use-artwork-color";
import { useEpisodeMenuSections } from "./use-episode-menu-sections";

interface UpNextCardProps {
  readonly extraActions?: readonly IosMenuAction[] | undefined;
  readonly isCurrent: boolean;
  readonly isPlaying: boolean;
  readonly item: PodcastQueueItem;
  readonly progress: PodcastProgress | undefined;
}

export function UpNextCard<Props extends UpNextCardProps>({
  extraActions,
  isCurrent,
  isPlaying,
  item,
  progress,
}: Readonly<Props>): React.JSX.Element {
  const { locale, messages, now } = usePodcasts();
  const artworkColor = useArtworkColor(item.podcast.artworkUrl);
  const durationSeconds = getEpisodeDurationSeconds(item.episode, progress);
  const remainingSeconds = progress
    ? Math.max(0, durationSeconds - progress.positionSeconds)
    : durationSeconds;
  const progressRatio =
    progress && durationSeconds > 0 ? progress.positionSeconds / durationSeconds : 0;
  const timeLabel =
    remainingSeconds > 0
      ? progress
        ? messages["{time} left"].replace(
            "{time}",
            formatListeningDuration(remainingSeconds, locale),
          )
        : formatListeningDuration(remainingSeconds, locale)
      : messages.Play;

  const menuSections = useEpisodeMenuSections({ extraActions, item });

  return (
    <li className="flex w-[min(82vw,340px)] shrink-0 snap-start md:w-85">
      <IosContextMenu
        sections={menuSections}
        className="relative flex w-full flex-col overflow-hidden rounded-ios-xl bg-ios-gray4-dark p-4 text-white shadow-ios-floating [transition-property:transform,background-color]"
        style={hasText(artworkColor) ? { backgroundColor: artworkColor } : undefined}
      >
        <div className="flex items-center gap-3">
          <PodcastArtwork src={item.podcast.artworkUrl} sizes="64px" className="w-16 rounded-md" />
          <span className="flex min-w-0 flex-col">
            <Text
              as="span"
              className="text-ios-caption1 font-semibold tracking-[0.04em] text-white/70 uppercase"
            >
              {progress ? messages.Resume : messages["New Episode"]}
            </Text>
            <Text
              as="span"
              className="text-ios-caption1 font-semibold tracking-[0.04em] text-white/70 uppercase"
            >
              {formatEpisodeDate(item.episode.publishedAt, locale, now)}
            </Text>
          </span>
        </div>
        <PodcastLink
          item={item}
          className="mt-3 outline-none after:absolute after:inset-0 focus-visible:underline"
        >
          <Text as="span" numberOfLines={2} className="text-ios-title3 font-bold text-white">
            {item.episode.title}
          </Text>
        </PodcastLink>
        <Text numberOfLines={2} className="mt-1 min-h-10 text-ios-subheadline text-white/70">
          {item.episode.description}
        </Text>
        <div className="mt-auto flex items-center justify-between gap-2 pt-4">
          <button
            type="button"
            aria-label={`${isCurrent && isPlaying ? messages.Pause : messages.Play}: ${item.episode.title}`}
            className="relative z-10 inline-flex h-8 items-center gap-1.5 rounded-full bg-white px-3 text-ios-footnote font-semibold text-black outline-none focus-visible:ring-2 focus-visible:ring-white/70 active:opacity-70"
            style={hasText(artworkColor) ? { color: artworkColor } : undefined}
            onClick={function playOrPause() {
              if (isCurrent) togglePlayback();
              else playEpisode(item);
            }}
          >
            {isCurrent && isPlaying ? (
              <PauseFillIcon className="size-3" />
            ) : (
              <PlayFillIcon className="size-3" />
            )}
            {progressRatio > 0 ? (
              <span
                aria-hidden="true"
                className="relative h-1 w-7 overflow-hidden rounded-full bg-current/25"
              >
                <span
                  className="absolute inset-y-0 left-0 rounded-full bg-current"
                  style={{ width: `${Math.max(4, progressRatio * 100)}%` }}
                />
              </span>
            ) : null}
            <span className="tabular-nums">{timeLabel}</span>
          </button>
          <IosMenu
            sections={menuSections}
            trigger={
              <button
                type="button"
                aria-label={`${messages.More}: ${item.episode.title}`}
                className="relative z-10 flex size-8 items-center justify-center rounded-full bg-white/15 text-white outline-none focus-visible:ring-2 focus-visible:ring-white/70 active:opacity-60"
              >
                <EllipsisIcon className="size-4" />
              </button>
            }
          />
        </div>
      </IosContextMenu>
    </li>
  );
}
