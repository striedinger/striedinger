import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

import {
  encodeCityMap,
  type AreaKind,
  type CityMapData,
  type FacadeStyle,
  type LandmarkKind,
  type MapArea,
  type MapBuilding,
  type MapLandmark,
  type MapPoint,
  type MapRoad,
  type PointKind,
  type RoadKind,
} from "../src/map/map-format.ts";

type Point = readonly [number, number];
type Tags = Readonly<Record<string, string>>;

interface OsmWay {
  readonly id: number;
  readonly tags: Tags;
  readonly nodes: readonly number[];
  readonly geometry: readonly Point[];
}

interface OsmRelation {
  readonly id: number;
  readonly tags: Tags;
  readonly outers: readonly (readonly Point[])[];
}

interface OsmNode {
  readonly id: number;
  readonly tags: Tags;
  readonly point: Point;
}

interface OsmExtract {
  readonly ways: readonly OsmWay[];
  readonly relations: readonly OsmRelation[];
  readonly nodes: readonly OsmNode[];
}

interface PolygonFeature {
  readonly id: number;
  readonly tags: Tags;
  readonly ring: readonly Point[];
}

const appDirectory = join(import.meta.dirname, "..");
const cacheDirectory = join(appDirectory, "node_modules", ".cache", "gridlock-map");
const outputPath = join(appDirectory, "src", "map", "midtown.bin");
const refresh = process.argv.includes("--refresh");

const originLatitude = 40.7531;
const originLongitude = -73.9812;
const gridAngle = (29 * Math.PI) / 180;
const metersPerDegreeLatitude = 110_574;
const metersPerDegreeLongitude = 111_320 * Math.cos((originLatitude * Math.PI) / 180);
const region = { minimumX: -2080, maximumX: 1380, minimumZ: -1650, maximumZ: 1560 } as const;

const endpoints = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.kumi.systems/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter",
] as const;

const roadClasses =
  "motorway|trunk|primary|secondary|tertiary|unclassified|residential|living_street|pedestrian|motorway_link|trunk_link|primary_link|secondary_link|tertiary_link";

const namedColors: Readonly<Record<string, number>> = {
  beige: 0xd9c9a3,
  black: 0x3a3a3e,
  brown: 0x8a5a3c,
  gray: 0x9a9a9a,
  grey: 0x9a9a9a,
  red: 0xa8473a,
  silver: 0xc0c4c8,
  tan: 0xc9a77c,
  white: 0xeeeae2,
  yellow: 0xe0c060,
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function toLocal(latitude: number, longitude: number): Point {
  const east = (longitude - originLongitude) * metersPerDegreeLongitude;
  const north = (latitude - originLatitude) * metersPerDegreeLatitude;
  const x = east * Math.cos(gridAngle) - north * Math.sin(gridAngle);
  const up = east * Math.sin(gridAngle) + north * Math.cos(gridAngle);
  return [x, -up];
}

function toGeographic(x: number, z: number): Point {
  const up = -z;
  const east = x * Math.cos(gridAngle) + up * Math.sin(gridAngle);
  const north = -x * Math.sin(gridAngle) + up * Math.cos(gridAngle);
  return [
    originLatitude + north / metersPerDegreeLatitude,
    originLongitude + east / metersPerDegreeLongitude,
  ];
}

function regionBox(): string {
  const corners = [
    toGeographic(region.minimumX, region.minimumZ),
    toGeographic(region.minimumX, region.maximumZ),
    toGeographic(region.maximumX, region.minimumZ),
    toGeographic(region.maximumX, region.maximumZ),
  ];
  const latitudes = corners.map((corner) => corner[0]);
  const longitudes = corners.map((corner) => corner[1]);
  const margin = 0.001;
  return [
    Math.min(...latitudes) - margin,
    Math.min(...longitudes) - margin,
    Math.max(...latitudes) + margin,
    Math.max(...longitudes) + margin,
  ]
    .map((value) => value.toFixed(5))
    .join(",");
}

async function queryOverpass(name: string, query: string): Promise<unknown> {
  mkdirSync(cacheDirectory, { recursive: true });
  const digest = createHash("sha256").update(query).digest("hex").slice(0, 12);
  const cachePath = join(cacheDirectory, `${name}-${digest}.json`);
  if (!refresh && existsSync(cachePath)) {
    const cached: unknown = JSON.parse(readFileSync(cachePath, "utf8"));
    return cached;
  }
  const parsed = await fetchFromEndpoints(query, 0);
  writeFileSync(cachePath, parsed);
  const result: unknown = JSON.parse(parsed);
  return result;
}

async function fetchFromEndpoints(query: string, attempt: number): Promise<string> {
  if (attempt >= endpoints.length * 4) throw new Error("Overpass failed on every endpoint");
  const endpoint = endpoints[attempt % endpoints.length] ?? endpoints[0];
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ data: query }),
      signal: AbortSignal.timeout(300_000),
    });
    const text = await response.text();
    if (response.ok && text.startsWith("{")) return text;
  } catch {
    process.stderr.write(`${endpoint} did not answer\n`);
  }
  if ((attempt + 1) % endpoints.length === 0) {
    await new Promise((resolve) => {
      setTimeout(resolve, 10_000);
    });
  }
  return fetchFromEndpoints(query, attempt + 1);
}

function readTags(value: unknown): Tags {
  if (!isRecord(value)) return {};
  const tags: Record<string, string> = {};
  for (const [key, entry] of Object.entries(value)) {
    if (typeof entry === "string") tags[key] = entry;
  }
  return tags;
}

function readGeometry(value: unknown): Point[] {
  if (!Array.isArray(value)) return [];
  const points: Point[] = [];
  for (const entry of value) {
    if (!isRecord(entry)) continue;
    const { lat: latitude, lon: longitude } = entry;
    if (typeof latitude === "number" && typeof longitude === "number") {
      points.push(toLocal(latitude, longitude));
    }
  }
  return points;
}

function readExtract(value: unknown): OsmExtract {
  const ways: OsmWay[] = [];
  const relations: OsmRelation[] = [];
  const nodes: OsmNode[] = [];
  const elements = isRecord(value) && Array.isArray(value["elements"]) ? value["elements"] : [];
  for (const element of elements) {
    if (!isRecord(element) || typeof element["id"] !== "number") continue;
    const { id } = element;
    const tags = readTags(element["tags"]);
    if (element["type"] === "node") {
      const { lat: latitude, lon: longitude } = element;
      if (typeof latitude === "number" && typeof longitude === "number") {
        nodes.push({ id, tags, point: toLocal(latitude, longitude) });
      }
    } else if (element["type"] === "way") {
      const nodeIds = Array.isArray(element["nodes"])
        ? element["nodes"].filter((node): node is number => typeof node === "number")
        : [];
      ways.push({ id, tags, nodes: nodeIds, geometry: readGeometry(element["geometry"]) });
    } else if (element["type"] === "relation") {
      const members = Array.isArray(element["members"]) ? element["members"] : [];
      const pieces = members
        .filter((member) => isRecord(member) && member["role"] === "outer")
        .map((member) => readGeometry(isRecord(member) ? member["geometry"] : null));
      relations.push({ id, tags, outers: assembleRings(pieces) });
    }
  }
  return { ways, relations, nodes };
}

function samePoint(first: Point | undefined, second: Point | undefined): boolean {
  if (first === undefined || second === undefined) return false;
  return Math.abs(first[0] - second[0]) < 0.01 && Math.abs(first[1] - second[1]) < 0.01;
}

function assembleRings(pieces: readonly (readonly Point[])[]): Point[][] {
  const remaining = pieces.filter((piece) => piece.length >= 2).map((piece) => Array.from(piece));
  const rings: Point[][] = [];
  while (remaining.length > 0) {
    const ring = remaining.shift() ?? [];
    let extended = true;
    while (!samePoint(ring[0], ring.at(-1)) && extended) {
      extended = false;
      for (let index = 0; index < remaining.length; index += 1) {
        const piece = remaining[index] ?? [];
        if (samePoint(piece[0], ring.at(-1))) ring.push(...piece.slice(1));
        else if (samePoint(piece.at(-1), ring.at(-1))) ring.push(...piece.toReversed().slice(1));
        else continue;
        remaining.splice(index, 1);
        extended = true;
        break;
      }
    }
    if (samePoint(ring[0], ring.at(-1)) && ring.length >= 4) rings.push(ring.slice(0, -1));
  }
  return rings;
}

function signedArea(ring: readonly Point[]): number {
  let area = 0;
  for (let index = 0; index < ring.length; index += 1) {
    const current = ring[index];
    const next = ring[(index + 1) % ring.length];
    if (current === undefined || next === undefined) continue;
    area += current[0] * next[1] - next[0] * current[1];
  }
  return area / 2;
}

function centroidOf(ring: readonly Point[]): Point {
  let x = 0;
  let z = 0;
  for (const point of ring) {
    x += point[0] / ring.length;
    z += point[1] / ring.length;
  }
  return [x, z];
}

function containsPoint(ring: readonly Point[], point: Point): boolean {
  let inside = false;
  for (let index = 0, previous = ring.length - 1; index < ring.length; previous = index++) {
    const current = ring[index];
    const before = ring[previous];
    if (current === undefined || before === undefined) continue;
    const crosses =
      current[1] > point[1] !== before[1] > point[1] &&
      point[0] <
        ((before[0] - current[0]) * (point[1] - current[1])) / (before[1] - current[1]) +
          current[0];
    if (crosses) inside = !inside;
  }
  return inside;
}

function insideRegion(point: Point): boolean {
  return (
    point[0] > region.minimumX &&
    point[0] < region.maximumX &&
    point[1] > region.minimumZ &&
    point[1] < region.maximumZ
  );
}

function clipAgainst(
  ring: readonly Point[],
  inside: (point: Point) => boolean,
  cross: (from: Point, to: Point) => Point,
): Point[] {
  const result: Point[] = [];
  for (let index = 0; index < ring.length; index += 1) {
    const current = ring[index];
    const next = ring[(index + 1) % ring.length];
    if (current === undefined || next === undefined) continue;
    if (inside(current)) result.push(current);
    if (inside(current) !== inside(next)) result.push(cross(current, next));
  }
  return result;
}

function clipRingToRegion(ring: readonly Point[]): Point[] {
  let clipped: Point[] = [...ring];
  const edges = [
    { axis: 0, limit: region.minimumX, keepAbove: true },
    { axis: 0, limit: region.maximumX, keepAbove: false },
    { axis: 1, limit: region.minimumZ, keepAbove: true },
    { axis: 1, limit: region.maximumZ, keepAbove: false },
  ] as const;
  for (const { axis, limit, keepAbove } of edges) {
    clipped = clipAgainst(
      clipped,
      (point) => (keepAbove ? point[axis] >= limit : point[axis] <= limit),
      (from, to) => {
        const amount = (limit - from[axis]) / (to[axis] - from[axis]);
        return [from[0] + (to[0] - from[0]) * amount, from[1] + (to[1] - from[1]) * amount];
      },
    );
  }
  return clipped;
}

function clipLineToRegion(line: readonly Point[]): Point[][] {
  const pieces: Point[][] = [];
  let current: Point[] = [];
  for (const point of line) {
    if (insideRegion(point)) {
      current.push(point);
    } else if (current.length > 0) {
      if (current.length >= 2) pieces.push(current);
      current = [];
    }
  }
  if (current.length >= 2) pieces.push(current);
  return pieces;
}

function distanceToSegment(point: Point, start: Point, end: Point): number {
  const deltaX = end[0] - start[0];
  const deltaZ = end[1] - start[1];
  const lengthSquared = deltaX * deltaX + deltaZ * deltaZ;
  const amount =
    lengthSquared === 0
      ? 0
      : Math.max(
          0,
          Math.min(
            1,
            ((point[0] - start[0]) * deltaX + (point[1] - start[1]) * deltaZ) / lengthSquared,
          ),
        );
  return Math.hypot(point[0] - start[0] - deltaX * amount, point[1] - start[1] - deltaZ * amount);
}

function simplify(points: readonly Point[], tolerance: number): Point[] {
  if (points.length <= 2) return [...points];
  const first = points[0];
  const last = points.at(-1);
  if (first === undefined || last === undefined) return [];
  let farthest = 0;
  let farthestIndex = 0;
  for (let index = 1; index < points.length - 1; index += 1) {
    const point = points[index];
    if (point === undefined) continue;
    const distance = distanceToSegment(point, first, last);
    if (distance > farthest) {
      farthest = distance;
      farthestIndex = index;
    }
  }
  if (farthest <= tolerance) return [first, last];
  return [
    ...simplify(points.slice(0, farthestIndex + 1), tolerance).slice(0, -1),
    ...simplify(points.slice(farthestIndex), tolerance),
  ];
}

function simplifyRing(ring: readonly Point[], tolerance: number): Point[] {
  const first = ring[0];
  if (first === undefined) return [];
  const simplified = simplify([...ring, first], tolerance).slice(0, -1);
  return simplified.length >= 3 ? simplified : [];
}

function flatten(points: readonly Point[]): number[] {
  return points.flatMap((point) => [point[0], point[1]]);
}

function parseLength(value: string | undefined): number | null {
  if (value === undefined) return null;
  const match = /\d+(?:\.\d+)?/u.exec(value);
  if (match === null) return null;
  const number = Number(match[0]);
  return /ft|'/u.test(value) ? number * 0.3048 : number;
}

function heightOf(tags: Tags): number {
  const height = parseLength(tags["height"]);
  if (height !== null) return Math.max(3, height);
  const levels = parseLength(tags["building:levels"]);
  if (levels !== null) return levels * 3.4 + 1;
  return tags["building"] === "roof" ? 5 : 12;
}

function baseOf(tags: Tags): number {
  const minimum = parseLength(tags["min_height"]);
  if (minimum !== null) return minimum;
  const level = parseLength(tags["building:min_level"]);
  return level === null ? 0 : level * 3.4;
}

function colorOf(tags: Tags): number | null {
  const value = (tags["building:colour"] ?? tags["colour"] ?? "").trim().toLowerCase();
  if (/^#[\da-f]{6}$/u.test(value)) return Number.parseInt(value.slice(1), 16);
  if (/^#[\da-f]{3}$/u.test(value)) {
    return Number.parseInt(
      value
        .slice(1)
        .split("")
        .map((digit) => digit + digit)
        .join(""),
      16,
    );
  }
  return namedColors[value] ?? null;
}

function hashUnit(id: number): number {
  const mixed = Math.imul(id ^ (id >>> 15), 0x2c_1b_3c_6d) >>> 0;
  return (Math.imul(mixed ^ (mixed >>> 12), 0x29_7a_2d_39) >>> 0) / 4_294_967_296;
}

function styleOf(tags: Tags, height: number, id: number): FacadeStyle {
  const material = tags["building:material"];
  if (material === "brick") return "brick";
  if (material === "glass") return "glass";
  if (material !== undefined) return "stone";
  const roll = hashUnit(id);
  if (height > 90) return roll < 0.6 ? "glass" : "stone";
  if (height > 40) return roll < 0.35 ? "glass" : roll < 0.7 ? "stone" : "brick";
  const residential = tags["building"] === "apartments" || tags["building"] === "residential";
  return roll < (residential ? 0.75 : 0.55) ? "brick" : "stone";
}

function landmarkOf(tags: Tags): LandmarkKind | null {
  if (tags["name"] === "Empire State Building") return "empire-state";
  if (tags["name"] === "Chrysler Building") return "chrysler";
  return null;
}

function polygonFeatures(extract: OsmExtract, accept: (tags: Tags) => boolean): PolygonFeature[] {
  const features: PolygonFeature[] = [];
  for (const way of extract.ways) {
    if (!accept(way.tags) || way.geometry.length < 4) continue;
    if (!samePoint(way.geometry[0], way.geometry.at(-1))) continue;
    features.push({ id: way.id, tags: way.tags, ring: way.geometry.slice(0, -1) });
  }
  for (const relation of extract.relations) {
    if (!accept(relation.tags)) continue;
    for (const ring of relation.outers) {
      features.push({ id: relation.id, tags: relation.tags, ring });
    }
  }
  return features;
}

function prepareRing(ring: readonly Point[], tolerance: number): Point[] {
  const clipped = clipRingToRegion(simplifyRing(ring, tolerance));
  if (clipped.length < 3) return [];
  return signedArea(clipped) < 0 ? clipped.toReversed() : clipped;
}

class PartIndex {
  private readonly cells = new Map<string, Point[]>();

  constructor(points: readonly Point[]) {
    for (const point of points) {
      const key = PartIndex.key(point[0], point[1]);
      const cell = this.cells.get(key) ?? [];
      cell.push(point);
      this.cells.set(key, cell);
    }
  }

  static key(x: number, z: number): string {
    return `${String(Math.floor(x / 50))}:${String(Math.floor(z / 50))}`;
  }

  anyInside(ring: readonly Point[]): boolean {
    const xs = ring.map((point) => point[0]);
    const zs = ring.map((point) => point[1]);
    for (let x = Math.floor(Math.min(...xs) / 50); x <= Math.floor(Math.max(...xs) / 50); x += 1) {
      for (
        let z = Math.floor(Math.min(...zs) / 50);
        z <= Math.floor(Math.max(...zs) / 50);
        z += 1
      ) {
        const cell = this.cells.get(`${String(x)}:${String(z)}`) ?? [];
        if (cell.some((point) => containsPoint(ring, point))) return true;
      }
    }
    return false;
  }
}

class RingIndex {
  private readonly cells = new Map<string, (readonly Point[])[]>();

  add(ring: readonly Point[]): void {
    const xs = ring.map((point) => point[0]);
    const zs = ring.map((point) => point[1]);
    for (let x = Math.floor(Math.min(...xs) / 50); x <= Math.floor(Math.max(...xs) / 50); x += 1) {
      for (
        let z = Math.floor(Math.min(...zs) / 50);
        z <= Math.floor(Math.max(...zs) / 50);
        z += 1
      ) {
        const key = `${String(x)}:${String(z)}`;
        const cell = this.cells.get(key) ?? [];
        cell.push(ring);
        this.cells.set(key, cell);
      }
    }
  }

  covers(point: Point): boolean {
    const cell = this.cells.get(PartIndex.key(point[0], point[1])) ?? [];
    return cell.some((ring) => containsPoint(ring, point));
  }
}

function buildBuildings(
  extract: OsmExtract,
  onLand: (point: Point) => boolean,
): {
  readonly buildings: MapBuilding[];
  readonly landmarks: MapLandmark[];
} {
  const parts = polygonFeatures(extract, (tags) => tags["building:part"] !== undefined);
  const outlines = polygonFeatures(extract, (tags) => tags["building"] !== undefined);
  const partIndex = new PartIndex(parts.map((part) => centroidOf(part.ring)));
  const outlineIndex = new RingIndex();
  const buildings: MapBuilding[] = [];
  const landmarkTops = new Map<LandmarkKind, { point: Point; height: number }>();
  for (const outline of outlines) {
    const ring = prepareRing(outline.ring, 0.35);
    if (ring.length < 3 || Math.abs(signedArea(ring)) < 12 || !onLand(centroidOf(ring))) continue;
    const height = heightOf(outline.tags);
    const base = baseOf(outline.tags);
    const hasParts = partIndex.anyInside(ring);
    outlineIndex.add(ring);
    buildings.push({
      outline: flatten(ring),
      base,
      height,
      style: styleOf(outline.tags, height, outline.id),
      color: colorOf(outline.tags),
      solid: base < 2.5 && outline.tags["building"] !== "roof",
      visible: !hasParts,
    });
    const landmark = landmarkOf(outline.tags);
    if (landmark !== null) landmarkTops.set(landmark, { point: centroidOf(ring), height });
  }
  for (const part of parts) {
    const ring = prepareRing(part.ring, 0.25);
    if (ring.length < 3 || Math.abs(signedArea(ring)) < 2 || !onLand(centroidOf(ring))) continue;
    const height = heightOf(part.tags);
    const base = baseOf(part.tags);
    const covered = outlineIndex.covers(centroidOf(ring));
    buildings.push({
      outline: flatten(ring),
      base,
      height,
      style: styleOf(part.tags, height, part.id),
      color: colorOf(part.tags),
      solid: !covered && base < 2.5,
      visible: true,
    });
    for (const [kind, top] of landmarkTops) {
      if (containsPoint(ring, top.point) && height > top.height) {
        landmarkTops.set(kind, { point: top.point, height });
      }
    }
  }
  const landmarks: MapLandmark[] = [];
  for (const [kind, top] of landmarkTops) {
    landmarks.push({ kind, x: top.point[0], z: top.point[1], height: top.height });
  }
  return { buildings, landmarks };
}

function roadKindOf(tags: Tags, line: readonly Point[]): RoadKind {
  const highway = tags["highway"] ?? "";
  if (highway === "pedestrian") return "plaza";
  if (highway.endsWith("_link")) return "ramp";
  if (highway === "motorway" || highway === "trunk") return "highway";
  const first = line[0];
  const last = line.at(-1);
  if (first === undefined || last === undefined) return "street";
  return Math.abs(last[1] - first[1]) > Math.abs(last[0] - first[0]) ? "avenue" : "street";
}

function roadWidthOf(tags: Tags): number {
  const width = parseLength(tags["width"]);
  if (width !== null && width > 3 && width < 40) return width;
  const lanes = parseLength(tags["lanes"]);
  if (lanes !== null && lanes > 0) return Math.min(30, lanes * 3.3 + 2.5);
  const highway = tags["highway"] ?? "";
  if (highway.endsWith("_link")) return 7;
  const widths: Readonly<Record<string, number>> = {
    motorway: 15,
    trunk: 15,
    primary: 17,
    secondary: 13,
    tertiary: 11,
    residential: 10,
    unclassified: 9,
    living_street: 7,
    pedestrian: 9,
  };
  return widths[highway] ?? 9;
}

function onewayOf(tags: Tags): number {
  const value = tags["oneway"];
  if (value === "-1") return -1;
  if (value === "yes" || value === "1" || value === "true") return 1;
  return tags["highway"] === "motorway" || tags["highway"] === "motorway_link" ? 1 : 0;
}

function isSurfaceRoad(way: OsmWay): boolean {
  const { tags } = way;
  const pattern = new RegExp(`^(${roadClasses})$`, "u");
  if (!pattern.test(tags["highway"] ?? "")) return false;
  if (tags["tunnel"] !== undefined && tags["tunnel"] !== "no") return false;
  if (tags["covered"] === "yes" || tags["area"] === "yes") return false;
  const layer = Math.trunc(Number(tags["layer"] ?? "0"));
  if (layer < 0) return false;
  return !(tags["bridge"] !== undefined && tags["bridge"] !== "no" && layer > 0);
}

function buildRoads(extract: OsmExtract, onLand: (point: Point) => boolean): MapRoad[] {
  const ways = extract.ways.filter((way) => isSurfaceRoad(way));
  const usage = new Map<number, number>();
  for (const way of ways) {
    if (way.tags["highway"] === "pedestrian") continue;
    way.nodes.forEach((node, index) => {
      const endpoint = index === 0 || index === way.nodes.length - 1 ? 2 : 1;
      usage.set(node, (usage.get(node) ?? 0) + endpoint);
    });
  }
  const roads: MapRoad[] = [];
  for (const way of ways) {
    const splitHere = way.tags["highway"] !== "pedestrian";
    let piece: Point[] = [];
    way.geometry.forEach((point, index) => {
      piece.push(point);
      const node = way.nodes[index];
      const shared = node !== undefined && (usage.get(node) ?? 0) > 1;
      const last = index === way.geometry.length - 1;
      if ((splitHere && shared && piece.length >= 2) || last) {
        for (const clipped of clipLineToRegion(simplify(piece, 0.4))) {
          if (!clipped.every((linePoint) => onLand(linePoint))) continue;
          roads.push({
            line: flatten(clipped),
            kind: roadKindOf(way.tags, clipped),
            width: roadWidthOf(way.tags),
            oneway: onewayOf(way.tags),
          });
        }
        piece = [point];
      }
    });
  }
  return roads;
}

function areaKindOf(tags: Tags): AreaKind | null {
  const leisure = tags["leisure"];
  if (leisure === "pitch") return "pitch";
  if (leisure === "playground") return "playground";
  if (leisure === "park" || leisure === "garden" || tags["landuse"] === "grass") return "park";
  return null;
}

function landShare(ring: readonly Point[], onLand: (point: Point) => boolean): number {
  const xs = ring.map((point) => point[0]);
  const zs = ring.map((point) => point[1]);
  const minimumX = Math.min(...xs);
  const minimumZ = Math.min(...zs);
  const spanX = Math.max(...xs) - minimumX;
  const spanZ = Math.max(...zs) - minimumZ;
  let inside = 0;
  let land = 0;
  for (let column = 0; column < 16; column += 1) {
    for (let row = 0; row < 16; row += 1) {
      const sample: Point = [
        minimumX + ((column + 0.5) / 16) * spanX,
        minimumZ + ((row + 0.5) / 16) * spanZ,
      ];
      if (!containsPoint(ring, sample)) continue;
      inside += 1;
      if (onLand(sample)) land += 1;
    }
  }
  return inside === 0 ? 0 : land / inside;
}

function buildAreas(extract: OsmExtract, onLand: (point: Point) => boolean): MapArea[] {
  const areas: MapArea[] = [];
  for (const feature of polygonFeatures(extract, (tags) => areaKindOf(tags) !== null)) {
    const kind = areaKindOf(feature.tags);
    const ring = prepareRing(feature.ring, 0.6);
    if (kind === null || ring.length < 3 || Math.abs(signedArea(ring)) < 30) continue;
    if (landShare(ring, onLand) < 0.85) continue;
    areas.push({ kind, outline: flatten(ring) });
  }
  return areas.toSorted(
    (first, second) => (first.kind === "park" ? 0 : 1) - (second.kind === "park" ? 0 : 1),
  );
}

function pointKindOf(tags: Tags): PointKind | null {
  if (tags["highway"] === "traffic_signals") return "signal";
  if (tags["railway"] === "subway_entrance") return "subway";
  if (tags["natural"] === "tree") return "tree";
  return null;
}

function buildPoints(extract: OsmExtract, onLand: (point: Point) => boolean): MapPoint[] {
  const points: MapPoint[] = [];
  for (const node of extract.nodes) {
    const kind = pointKindOf(node.tags);
    if (kind === null || !insideRegion(node.point) || !onLand(node.point)) continue;
    points.push({ kind, x: node.point[0], z: node.point[1] });
  }
  return points;
}

function buildLand(extract: OsmExtract): Point[] {
  const rings = extract.relations.flatMap((relation) => relation.outers);
  const island = rings.toSorted(
    (first, second) => Math.abs(signedArea(second)) - Math.abs(signedArea(first)),
  )[0];
  if (island === undefined) throw new Error("Manhattan outline is missing");
  return prepareRing(island, 1);
}

async function main(): Promise<void> {
  const box = regionBox();
  const cityQuery = `[out:json][timeout:240][bbox:${box}];
(
  way["building"];
  relation["building"];
  way["building:part"];
  relation["building:part"];
  way["highway"~"^(${roadClasses})$"];
  way["leisure"~"^(park|garden|playground|pitch)$"];
  relation["leisure"="park"];
  way["landuse"="grass"];
  node["highway"="traffic_signals"];
  node["railway"="subway_entrance"];
  node["natural"="tree"];
);
out geom;`;
  const islandQuery = `[out:json][timeout:120];
is_in(${String(originLatitude)},${String(originLongitude)})->.area;
rel(pivot.area)["place"="island"];
out geom;`;
  const city = readExtract(await queryOverpass("city", cityQuery));
  const island = readExtract(await queryOverpass("island", islandQuery));
  const land = buildLand(island);
  function onLand(point: Point): boolean {
    return containsPoint(land, point);
  }
  const { buildings, landmarks } = buildBuildings(city, onLand);
  const data: CityMapData = {
    bounds: region,
    land: flatten(land),
    buildings,
    roads: buildRoads(city, onLand),
    areas: buildAreas(city, onLand),
    points: buildPoints(city, onLand),
    landmarks,
  };
  const encoded = encodeCityMap(data);
  writeFileSync(outputPath, encoded);
  process.stdout.write(
    `${String(data.buildings.length)} buildings, ${String(data.roads.length)} roads, ${String(data.areas.length)} areas, ${String(data.points.length)} points, ${String(data.landmarks.length)} landmarks, ${String(encoded.length)} bytes\n`,
  );
}

await main();
