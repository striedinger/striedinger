import { readFileSync, writeFileSync } from "node:fs";

import { encodePolyline } from "../lib/mta/polyline.ts";

type Point = readonly [number, number];

interface SerializedRoute {
  readonly color: string;
  readonly shapes: Array<{
    readonly direction: number;
    readonly headsign: string;
    readonly polyline: string;
  }>;
}

interface ShapeUsage {
  readonly shapeId: string;
  readonly route: string;
  readonly direction: number;
  readonly headsigns: Map<string, number>;
  tripCount: number;
}

const [, , outputPath, ...sourceDirectories] = process.argv;
if (outputPath === undefined || sourceDirectories.length === 0)
  throw new Error("Usage: node generate-bus-routes.mts <output-file> <gtfs-directory>...");

const metersPerLatitude = 111_320;
const metersPerLongitude = metersPerLatitude * Math.cos((40.73 * Math.PI) / 180);
const simplifyMeters = 2.5;
const sharedStreetMeters = 30;
const uniqueStretchMeters = 120;

function parseLine(line: string): string[] {
  const cells: string[] = [];
  let cell = "";
  let isQuoted = false;
  for (const character of line.trim()) {
    if (character === '"') isQuoted = !isQuoted;
    else if (character === "," && !isQuoted) {
      cells.push(cell);
      cell = "";
    } else cell += character;
  }
  return [...cells, cell];
}

function readRows(path: string): Array<Readonly<Record<string, string>>> {
  const [header = "", ...lines] = readFileSync(path, "utf8").trim().split("\n");
  const names = parseLine(header);
  return lines.map(function toRecord(line) {
    const cells = parseLine(line);
    return Object.fromEntries(
      names.map(function toEntry(name, index) {
        return [name, cells[index]?.trim() ?? ""] as const;
      }),
    );
  });
}

function formatName(name: string): string {
  return name
    .toLowerCase()
    .replaceAll(/(?<![\p{L}\d'])\p{L}/gu, function capitalize(letter) {
      return letter.toUpperCase();
    })
    .replaceAll(/\s+/gu, " ");
}

function distanceToSegment(point: Point, start: Point, end: Point): number {
  const deltaX = (end[0] - start[0]) * metersPerLongitude;
  const deltaY = (end[1] - start[1]) * metersPerLatitude;
  const pointX = (point[0] - start[0]) * metersPerLongitude;
  const pointY = (point[1] - start[1]) * metersPerLatitude;
  const lengthSquared = deltaX ** 2 + deltaY ** 2 || 1;
  const ratio = Math.min(1, Math.max(0, (pointX * deltaX + pointY * deltaY) / lengthSquared));
  return Math.hypot(pointX - deltaX * ratio, pointY - deltaY * ratio);
}

function simplify(points: readonly Point[]): Point[] {
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last || points.length <= 2) return [...points];
  let farthestIndex = 0;
  let farthestMeters = simplifyMeters;
  for (const [index, point] of points.entries()) {
    const meters = distanceToSegment(point, first, last);
    if (meters <= farthestMeters) continue;
    farthestIndex = index;
    farthestMeters = meters;
  }
  if (farthestIndex === 0) return [first, last];
  return [
    ...simplify(points.slice(0, farthestIndex + 1)).slice(0, -1),
    ...simplify(points.slice(farthestIndex)),
  ];
}

function isNearPath(point: Point, path: readonly Point[]): boolean {
  return path.some(function isNearSegment(start, index) {
    const end = path[index + 1];
    return end !== undefined && distanceToSegment(point, start, end) < sharedStreetMeters;
  });
}

function measureUniqueMeters(
  path: readonly Point[],
  keptPaths: ReadonlyArray<readonly Point[]>,
): number {
  let meters = 0;
  for (const [index, end] of path.entries()) {
    const start = path[index - 1];
    if (!start) continue;
    const length = Math.hypot(
      (end[0] - start[0]) * metersPerLongitude,
      (end[1] - start[1]) * metersPerLatitude,
    );
    const middle: Point = [(start[0] + end[0]) / 2, (start[1] + end[1]) / 2];
    const isShared = keptPaths.some(function coversMiddle(kept) {
      return isNearPath(middle, kept);
    });
    if (!isShared) meters += length;
  }
  return meters;
}

const colors = new Map<string, string>();
const stopNames = new Map<string, string>();
const shapes = new Map<string, Point[]>();
const usages = new Map<string, ShapeUsage>();

for (const directory of sourceDirectories) {
  for (const row of readRows(`${directory}/routes.txt`))
    colors.set(row["route_id"] ?? "", row["route_color"] ?? "");
  for (const row of readRows(`${directory}/stops.txt`))
    stopNames.set(row["stop_id"] ?? "", formatName(row["stop_name"] ?? ""));
  for (const row of readRows(`${directory}/shapes.txt`)) {
    const key = `${directory}:${row["shape_id"]}`;
    const points = shapes.get(key) ?? [];
    points.push([Number(row["shape_pt_lon"]), Number(row["shape_pt_lat"])]);
    shapes.set(key, points);
  }
  for (const row of readRows(`${directory}/trips.txt`)) {
    const shapeId = `${directory}:${row["shape_id"]}`;
    const route = row["route_id"] ?? "";
    const direction = Number(row["direction_id"]);
    const key = `${route}|${direction}|${shapeId}`;
    const usage = usages.get(key) ?? {
      shapeId,
      route,
      direction,
      headsigns: new Map<string, number>(),
      tripCount: 0,
    };
    const headsign = formatName(
      (row["trip_headsign"] ?? "").replace(/^SELECT BUS\s+(?:SERVICE\s+)?/iu, ""),
    );
    usage.headsigns.set(headsign, (usage.headsigns.get(headsign) ?? 0) + 1);
    usage.tripCount += 1;
    usages.set(key, usage);
  }
}

const keptPathsByDirection = new Map<string, Point[][]>();
const routes = new Map<string, SerializedRoute>();
const orderedUsages = [...usages.values()].toSorted(function byRouteAndUse<
  UsageType extends ShapeUsage,
>(first: Readonly<UsageType>, second: Readonly<UsageType>) {
  return first.route.localeCompare(second.route, "en") || second.tripCount - first.tripCount;
});
for (const usage of orderedUsages) {
  const path = simplify(shapes.get(usage.shapeId) ?? []);
  const key = `${usage.route}|${usage.direction}`;
  const keptPaths = keptPathsByDirection.get(key) ?? [];
  if (path.length < 2 || measureUniqueMeters(path, keptPaths) < uniqueStretchMeters) continue;
  keptPaths.push(path);
  keptPathsByDirection.set(key, keptPaths);
  let headsign = "";
  let headsignTrips = 0;
  for (const [name, tripCount] of usage.headsigns) {
    if (tripCount <= headsignTrips) continue;
    headsign = name;
    headsignTrips = tripCount;
  }
  const color = colors.get(usage.route);
  const route = routes.get(usage.route) ?? {
    color: color === undefined || color === "" ? "#0039a6" : `#${color.toLowerCase()}`,
    shapes: [],
  };
  route.shapes.push({ direction: usage.direction, headsign, polyline: encodePolyline(path) });
  routes.set(usage.route, route);
}

const stops = [...stopNames]
  .map(function toLine(entry: readonly [string, string]) {
    return entry.join("\t");
  })
  .toSorted()
  .join("\n");
writeFileSync(outputPath, `${JSON.stringify({ routes: Object.fromEntries(routes), stops })}\n`);
process.stdout.write(`${routes.size} routes, ${stopNames.size} stops\n`);
