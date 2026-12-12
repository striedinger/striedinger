import type { Locale } from "@workspace/i18n";
import type * as React from "react";

import { connection } from "next/server";
import { cache } from "react";

import type { ListeningState } from "../../../lib/spotify/parse-listening-state";
import type { NowPlayingLabels } from "./now-playing-card";

import { IosRevealTransition } from "../../../components/ios/ios-reveal-transition";
import { getRelativeTimeFormat } from "../../../lib/intl-cache";
import { getListeningState } from "../../../lib/spotify/listening-state";
import { hasText } from "../../../lib/values";
import { getListeningTranslator } from "../../../messages/listening/get-translator";
import { ListeningRefresher } from "./listening-refresher";
import { loadArtworkBackdrop } from "./load-artwork-backdrop";
import { NowPlayingCard } from "./now-playing-card";

const requestTime = cache(Date.now);

type Translate = Awaited<ReturnType<typeof getListeningTranslator>>;

interface NowPlayingLoaderProps {
  readonly locale: Locale;
}

export async function NowPlayingLoader({
  locale,
}: NowPlayingLoaderProps): Promise<React.JSX.Element> {
  await connection();
  const [state, translate] = await Promise.all([
    getListeningState(),
    getListeningTranslator(locale),
  ]);
  const artworkUrl = state.status === "unavailable" ? undefined : state.track?.artworkUrl;
  const backdropUrl = hasText(artworkUrl) ? await loadArtworkBackdrop(artworkUrl) : null;
  const now = requestTime();
  const elapsedMs = getElapsedMs(state, now);
  const labels: NowPlayingLabels = {
    title: translate("What Hugo is listening to"),
    nothingPlaying: translate("Nothing playing"),
    checkBack: translate("Check back in a bit"),
    openInSpotify: translate("Open in Spotify"),
    openSpotify: translate("Open Spotify"),
    cover: translate("{album} cover"),
    playbackPosition: translate("Playback position"),
    progressValue: translate("{elapsed} of {total}"),
  };

  return (
    <IosRevealTransition className="size-full">
      <NowPlayingCard
        backdropUrl={backdropUrl}
        elapsedMs={elapsedMs}
        labels={labels}
        state={state}
        statusLabel={describeStatus(state, now, locale, translate)}
      />
      <ListeningRefresher
        msUntilTrackEnds={
          state.status === "playing" ? state.track.durationMs - (elapsedMs ?? 0) : null
        }
      />
    </IosRevealTransition>
  );
}

function getElapsedMs(state: ListeningState, now: number) {
  if (state.status === "paused") return state.progressMs;
  if (state.status !== "playing") return null;
  return Math.min(state.track.durationMs, state.progressMs + Math.max(0, now - state.observedAt));
}

function describeStatus(state: ListeningState, now: number, locale: Locale, translate: Translate) {
  if (state.status === "playing") return translate("Listening now");
  if (state.status === "paused") return translate("Paused");
  if (state.status === "idle" && state.track) {
    return hasText(state.playedAt)
      ? translate("Last played {time}").replace(
          "{time}",
          formatTimeAgo(Date.parse(state.playedAt), now, locale),
        )
      : translate("Recently played");
  }
  return translate("Not listening right now");
}

const timeUnits = [
  { unit: "day", milliseconds: 86_400_000 },
  { unit: "hour", milliseconds: 3_600_000 },
] as const;
const minuteMilliseconds = 60_000;

function formatTimeAgo(timestamp: number, now: number, locale: Locale) {
  const elapsed = Math.max(0, now - timestamp);
  const format = getRelativeTimeFormat(locale, { numeric: "auto", style: "long" });
  for (const { unit, milliseconds } of timeUnits) {
    if (elapsed >= milliseconds) return format.format(-Math.floor(elapsed / milliseconds), unit);
  }
  return format.format(-Math.max(1, Math.floor(elapsed / minuteMilliseconds)), "minute");
}
