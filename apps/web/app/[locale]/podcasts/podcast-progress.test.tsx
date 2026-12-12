import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { Podcast, PodcastEpisode } from "./types";

import { readPodcastProgress, savePodcastProgress } from "./podcast-progress";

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

describe("podcast progress storage", function () {
  afterEach(function restoreStorage() {
    vi.restoreAllMocks();
  });

  it("keeps playback usable when browser storage is blocked", function () {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(function denyRead() {
      throw new DOMException("Blocked", "SecurityError");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(function denyWrite() {
      throw new DOMException("Full", "QuotaExceededError");
    });
    expect(readPodcastProgress()).toEqual([]);
    expect(savePodcastProgress(podcast, createEpisode(1), 20, 60)).toHaveLength(1);
  });

  it("ignores malformed progress even if removing it fails", function () {
    window.localStorage.setItem("podcast-progress:v1", "{");
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(function denyRemove() {
      throw new DOMException("Blocked", "SecurityError");
    });
    expect(readPodcastProgress()).toEqual([]);
  });

  beforeEach(function clearProgress() {
    window.localStorage.clear();
  });

  it("keeps only the 30 most recently used episodes", function () {
    for (let index = 0; index < 31; index += 1) {
      savePodcastProgress(podcast, createEpisode(index), 15, 60);
    }

    const progress = readPodcastProgress();
    expect(progress).toHaveLength(30);
    expect(progress[0]?.episode.id).toBe("episode-30");
    expect(
      progress.some(function includesEvictedEpisode(item) {
        return item.episode.id === "episode-0";
      }),
    ).toBe(false);
  });

  it("touches an existing episode and moves it to the front", function () {
    const firstEpisode = createEpisode(1);
    savePodcastProgress(podcast, firstEpisode, 15, 60);
    savePodcastProgress(podcast, createEpisode(2), 15, 60);
    savePodcastProgress(podcast, firstEpisode, 20, 60);

    const progress = readPodcastProgress();
    expect(
      progress.map(function getEpisodeId(item) {
        return item.episode.id;
      }),
    ).toEqual(["episode-1", "episode-2"]);
    expect(progress[0]?.positionSeconds).toBe(20);
  });

  it("does not retain negligible or completed playback", function () {
    const episode = createEpisode(1);
    savePodcastProgress(podcast, episode, 4, 60);
    expect(readPodcastProgress()).toEqual([]);

    savePodcastProgress(podcast, episode, 20, 60);
    savePodcastProgress(podcast, episode, 55, 60);
    expect(readPodcastProgress()).toEqual([]);
  });

  it("drops a stored episode with an unsafe audio link and keeps the others", function () {
    const progressItem = {
      podcast,
      positionSeconds: 15,
      durationSeconds: 60,
      updatedAt: "2026-07-19T00:00:00.000Z",
    };
    const unsafeEpisode = { ...createEpisode(1), audioUrl: "javascript:alert(1)" };
    window.localStorage.setItem(
      "podcast-progress:v1",
      JSON.stringify({
        version: 1,
        items: [
          { ...progressItem, episode: unsafeEpisode },
          { ...progressItem, episode: createEpisode(2) },
        ],
      }),
    );

    expect(
      readPodcastProgress().map(function getEpisodeId(item) {
        return item.episode.id;
      }),
    ).toEqual(["episode-2"]);
  });
});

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
