import type { LiveTrain, LiveTrainSnapshot, TrainStop } from "../../app/[locale]/mta/map/types";

import { hasText } from "../values";

const numberBase = 36;

function encodeTrain(train: LiveTrain, updatedAt: number): string {
  const firstTime = train.stops[0]?.[1] ?? updatedAt;
  let previousTime = updatedAt;
  const times = train.stops.map(function toDelay([, time]) {
    const delay = time - previousTime;
    previousTime = time;
    return delay.toString(numberBase);
  });
  return [
    train.id,
    train.route,
    train.direction,
    train.destination,
    train.approachStationId ?? "",
    train.origin?.[0] ?? "",
    train.origin ? (firstTime - train.origin[1]).toString(numberBase) : "",
    train.stops
      .map(function readStation([stationId]) {
        return stationId;
      })
      .join(" "),
    times.join(" "),
  ].join(",");
}

function encodeTrains(trains: readonly LiveTrain[], updatedAt: number): string {
  return trains
    .map(function toLine(train) {
      return encodeTrain(train, updatedAt);
    })
    .toSorted()
    .join("\n");
}

export function encodeSnapshot(snapshot: LiveTrainSnapshot): string {
  return [
    `${snapshot.updatedAt},${Number(snapshot.isComplete)}`,
    encodeTrains(snapshot.trains, snapshot.updatedAt),
    encodeTrains(snapshot.waitingTrains, snapshot.updatedAt),
  ].join("\n\n");
}

function decodeTrain(line: string, updatedAt: number): LiveTrain {
  const [
    id = "",
    route = "",
    direction,
    destination = "",
    approach = "",
    originStation = "",
    originLead = "",
    stationIds = "",
    delays = "",
  ] = line.split(",");
  const stations = stationIds.split(" ");
  let time = updatedAt;
  const stops = delays.split(" ").map(function toStop(delay, index): TrainStop {
    time += Number.parseInt(delay, numberBase);
    return [stations[index] ?? "", time];
  });
  const firstTime = stops[0]?.[1] ?? updatedAt;
  return {
    id,
    route,
    direction: direction === "S" ? "S" : "N",
    destination,
    origin: hasText(originStation)
      ? [originStation, firstTime - Number.parseInt(originLead, numberBase)]
      : null,
    approachStationId: hasText(approach) ? approach : null,
    stops,
  };
}

function decodeTrains(text: string, updatedAt: number): LiveTrain[] {
  if (!hasText(text)) return [];
  return text.split("\n").map(function toTrain(line) {
    return decodeTrain(line, updatedAt);
  });
}

export function decodeSnapshot(text: string): LiveTrainSnapshot | null {
  const match = /^(\d+),([01])\n\n/u.exec(text);
  if (!match) return null;
  const updatedAt = Number(match[1]);
  const body = text.slice(match[0].length);
  const waitingStart = body.startsWith("\n\n") ? 0 : body.indexOf("\n\n");
  if (waitingStart === -1) return null;
  return {
    trains: decodeTrains(body.slice(0, waitingStart), updatedAt),
    waitingTrains: decodeTrains(body.slice(waitingStart + 2), updatedAt),
    updatedAt,
    isComplete: match[2] === "1",
  };
}
