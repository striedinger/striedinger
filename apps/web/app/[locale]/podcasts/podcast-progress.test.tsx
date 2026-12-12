import { afterEach, describe, expect, it, vi } from "vitest";

import type { Podcast, PodcastEpisode } from "./types";

import { savePodcastProgress } from "./podcast-progress";

const podcast: Podcast = {
  id: "show-1",
  title: "A thoughtful show",
  author: "A curious host",
  artworkUrl: "https://example.com/art.jpg",
  genre: "Technology",
  url: "https://example.com/show",
};

function createEpisode(index: number): PodcastEpisode {
  return {
    id: `episode-${index}`,
    title: `Episode ${index}`,
    audioUrl: `https://example.com/episode-${index}.mp3`,
    description: "An episode description",
    durationMilliseconds: 60_000,
    publishedAt: "2026-07-19T00:00:00.000Z",
  };
}

async function restorePlayback(beforePlay?: number, buffering?: number) {
  vi.resetModules();
  window.localStorage.clear();
  const episode = createEpisode(1);
  window.localStorage.setItem("podcast-now-playing:v1", JSON.stringify({ podcast, episode }));
  savePodcastProgress(podcast, episode, 20, 60);
  const play = vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue();
  const { seekTo, togglePlayback } = await import("./podcast-player-store");
  if (beforePlay !== undefined) seekTo(beforePlay);
  togglePlayback();
  const audio = play.mock.contexts[0];
  if (!(audio instanceof HTMLMediaElement)) throw new TypeError("Expected playback to start");
  if (buffering !== undefined) seekTo(buffering);
  Object.defineProperty(audio, "duration", { value: 60 });
  audio.dispatchEvent(new Event("loadedmetadata"));
  return audio.currentTime;
}

describe("podcast playback restoration", function () {
  afterEach(function resetPlayer() {
    vi.restoreAllMocks();
    window.localStorage.clear();
  });

  it.each([
    [35, undefined, 35],
    [0, undefined, 0],
    [35, 12, 12],
    [undefined, undefined, 20],
  ])(
    "respects seeks before play (%s) and while buffering (%s)",
    async (beforePlay, buffering, expected) => {
      expect(await restorePlayback(beforePlay, buffering)).toBe(expected);
    },
  );
});
