import GtfsRealtimeBindings from "gtfs-realtime-bindings";
import { describe, expect, it } from "vitest";

import { parseTrainFeed } from "./train-feed";

const { FeedMessage } = GtfsRealtimeBindings.transit_realtime;
const feedTime = 1_000_000;

interface Trip {
  readonly tripId: string;
  readonly stopIds: readonly string[];
  readonly isRunning: boolean;
}

function createFeed(trips: readonly Trip[]) {
  let entityCount = 0;
  function nextEntityId() {
    entityCount += 1;
    return String(entityCount).padStart(6, "0");
  }
  return FeedMessage.create({
    header: { gtfsRealtimeVersion: "1.0", timestamp: feedTime },
    entity: trips.flatMap(function toEntities({ tripId, stopIds, isRunning }) {
      const trip = { tripId, routeId: "1" };
      const update = {
        id: nextEntityId(),
        tripUpdate: {
          trip,
          stopTimeUpdate: stopIds.map(function toStop(stopId, index) {
            return { stopId, arrival: { time: feedTime + 60 * (index + 1) } };
          }),
        },
      };
      return isRunning ? [update, { id: nextEntityId(), vehicle: { trip } }] : [update];
    }),
  });
}

const early = { tripId: "early", stopIds: ["137S", "138S"], isRunning: true };
const late = { tripId: "late", stopIds: ["120N", "119N"], isRunning: true };

describe("train feeds", () => {
  it("keeps a train's identity when the feed renumbers its entries", () => {
    const before = parseTrainFeed("gtfs", createFeed([early, late])).trains;
    const after = parseTrainFeed("gtfs", createFeed([late])).trains;
    expect(after).toHaveLength(1);
    expect(after[0]?.id).toBe(before[1]?.id);
    expect(after[0]?.id).not.toBe(before[0]?.id);
  });

  it("lists trains that have not left yet apart from the running ones", () => {
    const waiting = { tripId: "waiting", stopIds: ["101S", "103S"], isRunning: false };
    const feed = parseTrainFeed("gtfs", createFeed([early, waiting]));
    expect(feed.trains.map((train) => train.id)).toEqual(["gtfs:early"]);
    expect(feed.waitingTrains[0]?.stops[0]).toEqual(["101", feedTime + 60]);
  });

  it("reports arrivals all the way to the end of a long trip", () => {
    const stopIds = Array.from({ length: 30 }, (_, index) => `${101 + index}S`);
    const feed = parseTrainFeed("gtfs", createFeed([{ tripId: "long", stopIds, isRunning: true }]));
    expect(feed.trains[0]?.stops.at(-1)?.[0]).toBe("130");
  });
});
