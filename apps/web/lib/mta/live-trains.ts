import "server-only";
import { cacheLife, cacheTag } from "next/cache";

import type { LiveTrainSnapshot } from "../../app/[locale]/mta/map/types";

import { fetchRealtimeFeed } from "./realtime-feed";
import { parseTrainFeed, type FeedTrains } from "./train-feed";

const realtimeFeeds = [
  "gtfs",
  "gtfs-ace",
  "gtfs-bdfm",
  "gtfs-g",
  "gtfs-jz",
  "gtfs-nqrw",
  "gtfs-l",
  "gtfs-si",
] as const;

export async function getLiveTrains(): Promise<LiveTrainSnapshot> {
  const feedResults = await Promise.all(
    realtimeFeeds.map(function loadFeed(feed) {
      return loadFeedTrains(feed).catch(function markUnavailableFeed() {
        return null;
      });
    }),
  );
  const loadedFeeds = feedResults.filter(function isLoaded<ResultType extends FeedTrains>(
    result: Readonly<ResultType> | null,
  ) {
    return result !== null;
  });
  if (loadedFeeds.length === 0) throw new Error("Every MTA realtime feed failed");
  return {
    trains: loadedFeeds.flatMap(function collectTrains<ResultType extends FeedTrains>(
      result: Readonly<ResultType>,
    ) {
      return result.trains;
    }),
    waitingTrains: loadedFeeds.flatMap(function collectWaitingTrains<ResultType extends FeedTrains>(
      result: Readonly<ResultType>,
    ) {
      return result.waitingTrains;
    }),
    updatedAt: Math.max(
      ...loadedFeeds.map(function readTimestamp<ResultType extends FeedTrains>(
        result: Readonly<ResultType>,
      ) {
        return result.updatedAt;
      }),
    ),
    isComplete: loadedFeeds.length === realtimeFeeds.length,
  };
}

async function loadFeedTrains(feed: string): Promise<FeedTrains> {
  "use cache";
  cacheLife({ stale: 10, revalidate: 15, expire: 60 });
  cacheTag("mta-trains", `mta-trains:${feed}`);

  return parseTrainFeed(feed, await fetchRealtimeFeed(feed));
}
