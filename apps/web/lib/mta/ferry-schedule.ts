import { strFromU8, unzipSync } from "fflate";
import "server-only";
import { cacheLife, cacheTag } from "next/cache";

import type { LocalPoint } from "../../app/[locale]/mta/map/local-space";
import type { FerryRoute } from "../../app/[locale]/mta/map/types";
import type { FerrySailing, FerryService } from "./ferry-timetable";

import { createLocalPath } from "../../app/[locale]/mta/map/local-path";
import { parseGtfsClock, parseGtfsTable, type GtfsRow } from "./gtfs";
import { encodePolyline } from "./polyline";

interface FerryTrip {
  readonly route: string;
  readonly headsign: string;
  readonly shape: string;
}

interface FerrySchedule {
  readonly routes: Readonly<Record<string, { readonly name: string; readonly color: string }>>;
  readonly trips: Readonly<Record<string, FerryTrip>>;
  readonly shapes: Readonly<Record<string, string>>;
  readonly stops: Readonly<Record<string, string>>;
}

const ferryRouteType = "4";
const separateRouteMeters = 250;
const weekdayNames = [
  "sunday",
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
] as const;

async function loadTables(url: string): Promise<(name: string) => GtfsRow[]> {
  const response = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0" },
    signal: AbortSignal.timeout(8_000),
    cache: "no-store",
  });
  if (!response.ok) throw new Error("Ferry schedule failed to load");
  const files = unzipSync(new Uint8Array(await response.arrayBuffer()));
  return function readTable(name) {
    const path = Object.keys(files).find(function isTable(candidate) {
      return candidate === name || candidate.endsWith(`/${name}`);
    });
    const file = path === undefined ? undefined : files[path];
    if (!file) throw new Error(`Ferry schedule is missing ${name}`);
    return parseGtfsTable(strFromU8(file));
  };
}

function readShapes(rows: readonly GtfsRow[]): Record<string, string> {
  const points = new Map<string, Array<readonly [number, number]>>();
  for (const row of rows) {
    const shape = points.get(row["shape_id"] ?? "") ?? [];
    shape.push([Number(row["shape_pt_lon"]), Number(row["shape_pt_lat"])]);
    points.set(row["shape_id"] ?? "", shape);
  }
  const shapes: Record<string, string> = {};
  for (const [shape, shapePoints] of points) shapes[shape] = encodePolyline(shapePoints);
  return shapes;
}

function readNames(rows: readonly GtfsRow[]): Record<string, string> {
  return Object.fromEntries(
    rows.map(function toName(row) {
      return [row["stop_id"] ?? "", row["stop_name"] ?? ""] as const;
    }),
  );
}

export async function getFerrySchedule(): Promise<FerrySchedule> {
  "use cache";
  cacheLife({ stale: 3_600, revalidate: 21_600, expire: 604_800 });
  cacheTag("ferry-schedule");

  const readTable = await loadTables(
    "https://nycferry.connexionz.net/rtt/public/utility/gtfs.aspx",
  );
  return {
    routes: Object.fromEntries(
      readTable("routes.txt").flatMap(function toRoute(row) {
        if (row["route_type"] !== ferryRouteType) return [];
        return [
          [
            row["route_id"] ?? "",
            { name: row["route_long_name"] ?? "", color: `#${row["route_color"]}`.toLowerCase() },
          ] as const,
        ];
      }),
    ),
    trips: Object.fromEntries(
      readTable("trips.txt").map(function toTrip(row) {
        return [
          row["trip_id"] ?? "",
          {
            route: row["route_id"] ?? "",
            headsign: (row["trip_headsign"] ?? "").replace(/\s*\([^)]*\)$/u, ""),
            shape: row["shape_id"] ?? "",
          },
        ] as const;
      }),
    ),
    shapes: readShapes(readTable("shapes.txt")),
    stops: readNames(readTable("stops.txt")),
  };
}

export async function getStatenIslandFerrySchedule(): Promise<{
  readonly sailings: readonly FerrySailing[];
  readonly services: readonly FerryService[];
}> {
  "use cache";
  cacheLife({ stale: 3_600, revalidate: 21_600, expire: 604_800 });
  cacheTag("ferry-schedule");

  const readTable = await loadTables(
    "https://www.nyc.gov/html/dot/downloads/misc/siferry-gtfs.zip",
  );
  const shapes = readShapes(readTable("shapes.txt"));
  const names = readNames(readTable("stops.txt"));
  const exceptions = readTable("calendar_dates.txt");
  const stopsByTrip = new Map<string, GtfsRow[]>();
  for (const row of readTable("stop_times.txt")) {
    const stops = stopsByTrip.get(row["trip_id"] ?? "") ?? [];
    stops.push(row);
    stopsByTrip.set(row["trip_id"] ?? "", stops);
  }

  function readDates(service: string, type: string): string[] {
    return exceptions.flatMap(function readDate(row) {
      return row["service_id"] === service && row["exception_type"] === type
        ? [row["date"] ?? ""]
        : [];
    });
  }

  return {
    sailings: readTable("trips.txt").flatMap(function toSailing(row) {
      const id = row["trip_id"] ?? "";
      const stops = stopsByTrip.get(id) ?? [];
      const first = stops[0];
      const last = stops.at(-1);
      const path = shapes[row["shape_id"] ?? ""];
      if (!first || !last || path === undefined) return [];
      return [
        {
          id,
          service: row["service_id"] ?? "",
          from: names[first["stop_id"] ?? ""] ?? "",
          to: names[last["stop_id"] ?? ""] ?? "",
          departure: parseGtfsClock(first["departure_time"] ?? ""),
          arrival: parseGtfsClock(last["arrival_time"] ?? ""),
          path,
        },
      ];
    }),
    services: readTable("calendar.txt").map(function toService(row) {
      const id = row["service_id"] ?? "";
      return {
        id,
        weekdays: weekdayNames.map(function runsOnWeekday(name) {
          return row[name] === "1";
        }),
        start: row["start_date"] ?? "",
        end: row["end_date"] ?? "",
        addedDates: readDates(id, "1"),
        removedDates: readDates(id, "2"),
      };
    }),
  };
}

export function selectFerryRoutes(candidates: readonly FerryRoute[]): FerryRoute[] {
  const selected: FerryRoute[] = [];
  const selectedPoints = new Map<string, LocalPoint[]>();
  for (const candidate of candidates) {
    const { points } = createLocalPath(candidate.path);
    const known = selectedPoints.get(candidate.color) ?? [];
    const separateCount = points.filter(function isSeparate(point) {
      return known.every(function isFar(other) {
        return Math.hypot(point[0] - other[0], point[1] - other[1]) > separateRouteMeters;
      });
    }).length;
    if (separateCount < 2) continue;
    selected.push(candidate);
    selectedPoints.set(candidate.color, [...known, ...points]);
  }
  return selected;
}
