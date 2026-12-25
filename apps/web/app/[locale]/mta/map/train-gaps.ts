import type { LiveTrain, LiveTrainSnapshot } from "./types";

const longestGapSeconds = 60;

interface SeenTrain {
  readonly train: LiveTrain;
  readonly seenAt: number;
}

export function createTrainGapFiller() {
  let seenTrains: ReadonlyMap<string, SeenTrain> = new Map();

  function fill(snapshot: LiveTrainSnapshot): LiveTrainSnapshot {
    const { updatedAt } = snapshot;
    const nextTrains = new Map<string, SeenTrain>();
    for (const train of snapshot.trains) nextTrains.set(train.id, { train, seenAt: updatedAt });
    const waitingIds = new Set(
      snapshot.waitingTrains.map(function readId(train) {
        return train.id;
      }),
    );
    const missingTrains: LiveTrain[] = [];
    for (const [id, seen] of seenTrains) {
      const lastStop = seen.train.stops.at(-1);
      const isMissing = !nextTrains.has(id) && !waitingIds.has(id);
      const isRecent = updatedAt - seen.seenAt <= longestGapSeconds;
      const hasStopsLeft = lastStop !== undefined && lastStop[1] > updatedAt + longestGapSeconds;
      if (!isMissing || !isRecent || !hasStopsLeft) continue;
      missingTrains.push(seen.train);
      nextTrains.set(id, seen);
    }
    seenTrains = nextTrains;
    return missingTrains.length === 0
      ? snapshot
      : { ...snapshot, trains: [...snapshot.trains, ...missingTrains] };
  }

  return { fill };
}
