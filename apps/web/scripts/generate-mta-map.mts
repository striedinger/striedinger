import { readFileSync, writeFileSync } from "node:fs";

import { encodePolyline } from "../lib/mta/polyline.ts";

type Point = readonly [number, number];

interface TripStop {
  readonly stationId: string;
  readonly seconds: number;
}

interface TripRecord {
  readonly route: string;
  readonly direction: "N" | "S";
  readonly shapeId: string;
  readonly stops: TripStop[];
}

const sourceDirectory = process.argv[2];
const outputDirectory = process.argv[3];
if (
  sourceDirectory === undefined ||
  sourceDirectory === "" ||
  outputDirectory === undefined ||
  outputDirectory === ""
)
  throw new Error("Usage: node generate-mta-map.mts <gtfs-directory> <output-directory>");

function readRows(fileName: string): string[][] {
  return readFileSync(`${sourceDirectory}/${fileName}`, "utf8")
    .trim()
    .split("\n")
    .slice(1)
    .map(function splitRow(line) {
      return line.trim().split(",");
    });
}

function normalizeRoute(route: string): string {
  const withoutExpress = route.replace(/X$/u, "");
  return withoutExpress === "GS" || withoutExpress === "FS" || withoutExpress === "H"
    ? "S"
    : withoutExpress;
}

function parseClock(value: string): number {
  const [hours = "0", minutes = "0", seconds = "0"] = value.split(":");
  return Number(hours) * 3_600 + Number(minutes) * 60 + Number(seconds);
}

const stationPoints = new Map<string, Point>();
for (const [id, , latitude, longitude, locationType] of readRows("stops.txt")) {
  if (locationType === "1" && id !== undefined)
    stationPoints.set(id, [Number(longitude), Number(latitude)]);
}

const shapePoints = new Map<string, Point[]>();
for (const [shapeId, , latitude, longitude] of readRows("shapes.txt")) {
  if (shapeId === undefined) continue;
  const points = shapePoints.get(shapeId) ?? [];
  points.push([Number(longitude), Number(latitude)]);
  shapePoints.set(shapeId, points);
}

const tripById = new Map<string, TripRecord>();
for (const [routeId, tripId, , , , shapeId] of readRows("trips.txt")) {
  if (routeId === undefined || tripId === undefined) continue;
  const resolvedShapeId = shapeId ?? tripId.split("_").at(-1) ?? "";
  tripById.set(tripId, {
    route: normalizeRoute(routeId),
    direction: resolvedShapeId.includes("..N") ? "N" : "S",
    shapeId: resolvedShapeId,
    stops: [],
  });
}

for (const [tripId, stopId, arrivalTime] of readRows("stop_times.txt")) {
  if (tripId === undefined || stopId === undefined || arrivalTime === undefined) continue;
  const trip = tripById.get(tripId);
  if (!trip) continue;
  trip.stops.push({ stationId: stopId.replace(/[NS]$/u, ""), seconds: parseClock(arrivalTime) });
}

function squaredDistance(first: Point, second: Point): number {
  const longitudeScale = Math.cos((first[1] * Math.PI) / 180);
  return ((first[0] - second[0]) * longitudeScale) ** 2 + (first[1] - second[1]) ** 2;
}

function projectOntoSegment(point: Point, start: Point, end: Point) {
  const deltaLongitude = end[0] - start[0];
  const deltaLatitude = end[1] - start[1];
  const lengthSquared = deltaLongitude ** 2 + deltaLatitude ** 2;
  const fraction =
    lengthSquared === 0
      ? 0
      : Math.min(
          1,
          Math.max(
            0,
            ((point[0] - start[0]) * deltaLongitude + (point[1] - start[1]) * deltaLatitude) /
              lengthSquared,
          ),
        );
  const projected: Point = [
    start[0] + deltaLongitude * fraction,
    start[1] + deltaLatitude * fraction,
  ];
  return { fraction, projected, distance: squaredDistance(point, projected) };
}

function locateOnShape(shape: readonly Point[], point: Point, startIndex: number) {
  let best = {
    index: startIndex,
    fraction: 0,
    projected: point,
    distance: Number.POSITIVE_INFINITY,
  };
  for (let index = startIndex; index < shape.length - 1; index += 1) {
    const start = shape[index];
    const end = shape[index + 1];
    if (!start || !end) continue;
    const candidate = projectOntoSegment(point, start, end);
    if (candidate.distance < best.distance) best = { index, ...candidate };
  }
  return best;
}

function perpendicularDistance(point: Point, start: Point, end: Point): number {
  return Math.sqrt(projectOntoSegment(point, start, end).distance);
}

function simplify(points: readonly Point[], tolerance: number): Point[] {
  if (points.length <= 2) return [...points];
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last) return [...points];
  let farthestIndex = 0;
  let farthestDistance = 0;
  for (let index = 1; index < points.length - 1; index += 1) {
    const point = points[index];
    if (!point) continue;
    const distance = perpendicularDistance(point, first, last);
    if (distance > farthestDistance) {
      farthestDistance = distance;
      farthestIndex = index;
    }
  }
  if (farthestDistance <= tolerance) return [first, last];
  return [
    ...simplify(points.slice(0, farthestIndex + 1), tolerance).slice(0, -1),
    ...simplify(points.slice(farthestIndex), tolerance),
  ];
}

function roundPoint(point: Point): Point {
  return [Math.round(point[0] * 100_000) / 100_000, Math.round(point[1] * 100_000) / 100_000];
}

function sliceShape(shape: readonly Point[], from: Point, to: Point): Point[] | null {
  const start = locateOnShape(shape, from, 0);
  const end = locateOnShape(shape, to, start.index);
  const tolerance = 0.0015 ** 2;
  if (start.distance > tolerance || end.distance > tolerance) return null;
  const path: Point[] = [start.projected];
  for (let index = start.index + 1; index <= end.index; index += 1) {
    const point = shape[index];
    if (point) path.push(point);
  }
  path.push(end.projected);
  return path;
}

function segmentKey(first: string, second: string): string {
  return first < second ? `${first}|${second}` : `${second}|${first}`;
}

const segmentPaths = new Map<string, Point[]>();
const segmentRoutes = new Map<string, Set<string>>();
const segmentDurations = new Map<string, number[]>();
const predecessorCounts = new Map<string, Map<string, number>>();

for (const trip of tripById.values()) {
  const shape = shapePoints.get(trip.shapeId);
  for (let index = 1; index < trip.stops.length; index += 1) {
    const previous = trip.stops[index - 1];
    const current = trip.stops[index];
    if (!previous || !current || previous.stationId === current.stationId) continue;
    const key = segmentKey(previous.stationId, current.stationId);
    const routes = segmentRoutes.get(key) ?? new Set<string>();
    routes.add(trip.route);
    segmentRoutes.set(key, routes);
    const durations = segmentDurations.get(key) ?? [];
    if (durations.length < 400) durations.push(current.seconds - previous.seconds);
    segmentDurations.set(key, durations);
    const predecessorKey = `${trip.route}:${trip.direction}:${current.stationId}`;
    const counts = predecessorCounts.get(predecessorKey) ?? new Map<string, number>();
    counts.set(previous.stationId, (counts.get(previous.stationId) ?? 0) + 1);
    predecessorCounts.set(predecessorKey, counts);
    if (segmentPaths.has(key)) continue;
    const firstPoint = stationPoints.get(key.split("|")[0] ?? "");
    const secondPoint = stationPoints.get(key.split("|")[1] ?? "");
    if (!firstPoint || !secondPoint) continue;
    const isForward = key.startsWith(`${previous.stationId}|`);
    const fromPoint = isForward ? firstPoint : secondPoint;
    const toPoint = isForward ? secondPoint : firstPoint;
    const sliced = shape ? sliceShape(shape, fromPoint, toPoint) : null;
    if (!sliced) continue;
    segmentPaths.set(key, isForward ? sliced : sliced.toReversed());
  }
}

interface SerializedSegment {
  readonly key: string;
  readonly routes: readonly string[];
  readonly seconds: number;
  readonly path: readonly Point[];
}

function serializeSegment<RoutesType extends ReadonlySet<string>>(
  key: string,
  routes: Readonly<RoutesType>,
): SerializedSegment {
  const [from = "", to = ""] = key.split("|");
  const fromPoint = stationPoints.get(from);
  const toPoint = stationPoints.get(to);
  const path = segmentPaths.get(key) ?? (fromPoint && toPoint ? [fromPoint, toPoint] : []);
  const durations = (segmentDurations.get(key) ?? []).toSorted(function ascending(first, second) {
    return first - second;
  });
  return {
    key,
    routes: [...routes].toSorted(function byName(first, second) {
      return first.localeCompare(second);
    }),
    seconds: Math.max(30, durations[Math.floor(durations.length / 2)] ?? 90),
    path: simplify(path, 0.00002).map(function roundSegmentPoint(point) {
      return roundPoint(point);
    }),
  };
}

function mostCommonPredecessor<CountsType extends ReadonlyMap<string, number>>(
  counts: Readonly<CountsType>,
): string {
  let bestStation = "";
  let bestCount = 0;
  for (const [station, count] of counts) {
    if (count > bestCount) {
      bestStation = station;
      bestCount = count;
    }
  }
  return bestStation;
}

const segments: SerializedSegment[] = [];
for (const key of [...segmentRoutes.keys()].toSorted()) {
  const segment = serializeSegment(key, segmentRoutes.get(key) ?? new Set<string>());
  if (segment.path.length >= 2) segments.push(segment);
}

const predecessors: Record<string, string> = {};
for (const key of [...predecessorCounts.keys()].toSorted()) {
  predecessors[key] = mostCommonPredecessor(predecessorCounts.get(key) ?? new Map());
}

const segmentSeconds: Record<string, number> = {};
interface ClientSegment {
  readonly key: string;
  readonly routes: readonly string[];
  readonly path: string;
}

const clientSegments: ClientSegment[] = [];
for (const segment of segments) {
  segmentSeconds[segment.key] = segment.seconds;
  clientSegments.push({
    key: segment.key,
    routes: segment.routes,
    path: encodePolyline(segment.path),
  });
}

const complexRoot = new Map<string, string>();
function findComplexRoot(stationId: string): string {
  const parent = complexRoot.get(stationId) ?? stationId;
  if (parent === stationId) return stationId;
  const root = findComplexRoot(parent);
  complexRoot.set(stationId, root);
  return root;
}
for (const [fromStationId, toStationId] of readRows("transfers.txt")) {
  if (
    fromStationId === undefined ||
    toStationId === undefined ||
    fromStationId === toStationId ||
    !stationPoints.has(fromStationId) ||
    !stationPoints.has(toStationId)
  )
    continue;
  const fromRoot = findComplexRoot(fromStationId);
  const toRoot = findComplexRoot(toStationId);
  if (fromRoot !== toRoot) complexRoot.set(toRoot, fromRoot);
}
const complexMembers = new Map<string, Set<string>>();
for (const stationId of complexRoot.keys()) {
  const root = findComplexRoot(stationId);
  const members = complexMembers.get(root) ?? new Set([root]);
  members.add(stationId);
  complexMembers.set(root, members);
}
const complexes: string[][] = [];
for (const members of complexMembers.values()) complexes.push([...members].toSorted());

writeFileSync(
  `${outputDirectory}/subway-complexes.json`,
  `${JSON.stringify(
    complexes.toSorted(function byFirstMember(first: readonly string[], second: readonly string[]) {
      return (first[0] ?? "").localeCompare(second[0] ?? "");
    }),
  )}\n`,
);
writeFileSync(`${outputDirectory}/subway-segments.json`, `${JSON.stringify(clientSegments)}\n`);
writeFileSync(
  `${outputDirectory}/subway-legs.json`,
  `${JSON.stringify({ predecessors, seconds: segmentSeconds })}\n`,
);
