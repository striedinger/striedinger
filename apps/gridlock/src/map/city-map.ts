import { decodeCityMap, type CityMapData, type MapBounds, type RoadKind } from "./map-format";
import { SpatialGrid, type GridEntry } from "./spatial-grid";
import { planStreetFurniture, type StreetFurniture } from "./street-furniture";

export type Surface = "road" | "sidewalk" | "grass";

export interface WallContact {
  readonly normalX: number;
  readonly normalZ: number;
  readonly depth: number;
  readonly pointX: number;
  readonly pointZ: number;
}

export interface RoadEdge {
  readonly index: number;
  readonly from: number;
  readonly to: number;
  readonly points: readonly number[];
  readonly distances: readonly number[];
  readonly length: number;
  readonly oneway: number;
  readonly halfWidth: number;
  readonly kind: RoadKind;
}

export interface RoadNode {
  readonly x: number;
  readonly z: number;
  readonly exits: readonly RoadExit[];
}

export interface RoadExit {
  readonly edge: number;
  readonly forward: boolean;
}

export interface RoadSample {
  readonly x: number;
  readonly z: number;
  readonly directionX: number;
  readonly directionZ: number;
}

export interface RoadSpot {
  readonly x: number;
  readonly z: number;
  readonly heading: number;
  readonly edge: number;
  readonly distance: number;
  readonly forward: boolean;
}

const wallCellSize = 16;
const roadCellSize = 24;
const parkCellSize = 40;
const postCellSize = 12;

function closestOnSegment(
  x: number,
  z: number,
  startX: number,
  startZ: number,
  endX: number,
  endZ: number,
): readonly [number, number] {
  const deltaX = endX - startX;
  const deltaZ = endZ - startZ;
  const lengthSquared = deltaX * deltaX + deltaZ * deltaZ;
  const amount =
    lengthSquared === 0
      ? 0
      : Math.max(0, Math.min(1, ((x - startX) * deltaX + (z - startZ) * deltaZ) / lengthSquared));
  return [startX + deltaX * amount, startZ + deltaZ * amount];
}

function polygonContains(outline: readonly number[], x: number, z: number): boolean {
  let inside = false;
  const count = outline.length / 2;
  for (let index = 0, previous = count - 1; index < count; previous = index++) {
    const currentX = outline[index * 2] ?? 0;
    const currentZ = outline[index * 2 + 1] ?? 0;
    const previousX = outline[previous * 2] ?? 0;
    const previousZ = outline[previous * 2 + 1] ?? 0;
    if (
      currentZ > z !== previousZ > z &&
      x < ((previousX - currentX) * (z - currentZ)) / (previousZ - currentZ) + currentX
    ) {
      inside = !inside;
    }
  }
  return inside;
}

function outlineBounds(outline: readonly number[]): readonly [number, number, number, number] {
  let minimumX = Infinity;
  let minimumZ = Infinity;
  let maximumX = -Infinity;
  let maximumZ = -Infinity;
  for (let index = 0; index < outline.length; index += 2) {
    const x = outline[index] ?? 0;
    const z = outline[index + 1] ?? 0;
    minimumX = Math.min(minimumX, x);
    maximumX = Math.max(maximumX, x);
    minimumZ = Math.min(minimumZ, z);
    maximumZ = Math.max(maximumZ, z);
  }
  return [minimumX, minimumZ, maximumX, maximumZ];
}

function wallLoop(outline: readonly number[]): number[] {
  const walls: number[] = [];
  const count = outline.length / 2;
  for (let index = 0; index < count; index += 1) {
    const next = (index + 1) % count;
    walls.push(
      outline[index * 2] ?? 0,
      outline[index * 2 + 1] ?? 0,
      outline[next * 2] ?? 0,
      outline[next * 2 + 1] ?? 0,
    );
  }
  return walls;
}

function segmentEntries(
  values: readonly number[],
  stride: number,
  paddingOffset: number,
): GridEntry[] {
  const entries: GridEntry[] = [];
  for (let offset = 0; offset < values.length; offset += stride) {
    const startX = values[offset] ?? 0;
    const startZ = values[offset + 1] ?? 0;
    const endX = values[offset + 2] ?? 0;
    const endZ = values[offset + 3] ?? 0;
    const padding = paddingOffset > 0 ? (values[offset + paddingOffset] ?? 0) : 0;
    entries.push({
      minimumX: Math.min(startX, endX) - padding,
      minimumZ: Math.min(startZ, endZ) - padding,
      maximumX: Math.max(startX, endX) + padding,
      maximumZ: Math.max(startZ, endZ) + padding,
    });
  }
  return entries;
}

export class CityMap {
  readonly data: CityMapData;
  readonly bounds: MapBounds;
  readonly edges: readonly RoadEdge[];
  readonly nodes: readonly RoadNode[];
  private readonly walls: readonly number[];
  private readonly wallGrid: SpatialGrid;
  private readonly roadSegments: readonly number[];
  private readonly roadGrid: SpatialGrid;
  private readonly parkGrid: SpatialGrid;
  private readonly edgeTotals: readonly number[];
  readonly furniture: StreetFurniture;
  private readonly postGrid: SpatialGrid;

  constructor(data: CityMapData) {
    this.data = data;
    this.bounds = data.bounds;
    const walls: number[] = [];
    for (const building of data.buildings) {
      if (building.solid) walls.push(...wallLoop(building.outline));
    }
    walls.push(...wallLoop(data.land));
    this.walls = walls;
    this.wallGrid = new SpatialGrid(data.bounds, wallCellSize, segmentEntries(walls, 4, 0));
    const roadSegments: number[] = [];
    for (const road of data.roads) {
      for (let index = 0; index + 3 < road.line.length; index += 2) {
        roadSegments.push(
          road.line[index] ?? 0,
          road.line[index + 1] ?? 0,
          road.line[index + 2] ?? 0,
          road.line[index + 3] ?? 0,
          road.width / 2,
        );
      }
    }
    this.roadSegments = roadSegments;
    this.roadGrid = new SpatialGrid(data.bounds, roadCellSize, segmentEntries(roadSegments, 5, 4));
    this.parkGrid = new SpatialGrid(
      data.bounds,
      parkCellSize,
      data.areas.map(function areaEntry(area): GridEntry | null {
        if (area.kind === "playground") return null;
        const [minimumX, minimumZ, maximumX, maximumZ] = outlineBounds(area.outline);
        return { minimumX, minimumZ, maximumX, maximumZ };
      }),
    );
    const graph = this.buildGraph();
    this.nodes = graph.nodes;
    this.edges = graph.edges;
    let total = 0;
    this.edgeTotals = this.edges.map(function runningTotal(edge) {
      total += edge.length;
      return total;
    });
    this.furniture = planStreetFurniture(this);
    this.postGrid = new SpatialGrid(
      data.bounds,
      postCellSize,
      this.furniture.posts.map(function postEntry(post): GridEntry {
        return {
          minimumX: post.x - post.radius,
          minimumZ: post.z - post.radius,
          maximumX: post.x + post.radius,
          maximumZ: post.z + post.radius,
        };
      }),
    );
  }

  touchesWall(x: number, z: number, radius: number): boolean {
    return this.wallContacts(x, z, radius).length > 0;
  }

  contacts(x: number, z: number, radius: number): WallContact[] {
    const found = this.wallContacts(x, z, radius);
    const { posts } = this.furniture;
    this.postGrid.near(x, z, radius, function touchPost(index) {
      const post = posts[index];
      if (post === undefined) return;
      const awayX = x - post.x;
      const awayZ = z - post.z;
      const distance = Math.hypot(awayX, awayZ);
      const reach = radius + post.radius;
      if (distance >= reach || distance < 1e-6) return;
      const normalX = awayX / distance;
      const normalZ = awayZ / distance;
      found.push({
        normalX,
        normalZ,
        depth: reach - distance,
        pointX: post.x + normalX * post.radius,
        pointZ: post.z + normalZ * post.radius,
      });
    });
    return found;
  }

  obstacleRaycast(
    x: number,
    z: number,
    directionX: number,
    directionZ: number,
    maximum: number,
  ): number {
    let nearest = this.raycast(x, z, directionX, directionZ, maximum);
    const { posts } = this.furniture;
    const candidates = new Set<number>();
    function collect(post: number): void {
      candidates.add(post);
    }
    const step = postCellSize / 2;
    for (let travelled = 0; travelled < nearest + step; travelled += step) {
      this.postGrid.near(x + directionX * travelled, z + directionZ * travelled, step, collect);
    }
    for (const index of candidates) {
      const post = posts[index];
      if (post === undefined) continue;
      const relativeX = post.x - x;
      const relativeZ = post.z - z;
      const along = relativeX * directionX + relativeZ * directionZ;
      if (along <= 0) continue;
      const across = Math.abs(relativeX * directionZ - relativeZ * directionX);
      if (across > post.radius) continue;
      const hit = along - Math.sqrt(post.radius * post.radius - across * across);
      if (hit >= 0 && hit < nearest) nearest = hit;
    }
    return nearest;
  }

  private wallContacts(x: number, z: number, radius: number): WallContact[] {
    const found: WallContact[] = [];
    const walls = this.walls;
    this.wallGrid.near(x, z, radius, (wall) => {
      const offset = wall * 4;
      const [closestX, closestZ] = closestOnSegment(
        x,
        z,
        walls[offset] ?? 0,
        walls[offset + 1] ?? 0,
        walls[offset + 2] ?? 0,
        walls[offset + 3] ?? 0,
      );
      const awayX = x - closestX;
      const awayZ = z - closestZ;
      const distance = Math.hypot(awayX, awayZ);
      if (distance >= radius || distance < 1e-6) return;
      found.push({
        normalX: awayX / distance,
        normalZ: awayZ / distance,
        depth: radius - distance,
        pointX: closestX,
        pointZ: closestZ,
      });
    });
    return found;
  }

  raycast(x: number, z: number, directionX: number, directionZ: number, maximum: number): number {
    const candidates = new Set<number>();
    const step = wallCellSize / 2;
    function collect(wall: number): void {
      candidates.add(wall);
    }
    for (let travelled = 0; travelled < maximum + step; travelled += step) {
      this.wallGrid.near(x + directionX * travelled, z + directionZ * travelled, step, collect);
    }
    let nearest = maximum;
    for (const wall of candidates) {
      const offset = wall * 4;
      const startX = this.walls[offset] ?? 0;
      const startZ = this.walls[offset + 1] ?? 0;
      const edgeX = (this.walls[offset + 2] ?? 0) - startX;
      const edgeZ = (this.walls[offset + 3] ?? 0) - startZ;
      const denominator = directionX * edgeZ - directionZ * edgeX;
      if (Math.abs(denominator) < 1e-9) continue;
      const relativeX = startX - x;
      const relativeZ = startZ - z;
      const along = (relativeX * edgeZ - relativeZ * edgeX) / denominator;
      const across = (relativeX * directionZ - relativeZ * directionX) / denominator;
      if (along >= 0 && across >= 0 && across <= 1 && along < nearest) nearest = along;
    }
    return nearest;
  }

  surfaceAt(x: number, z: number): Surface {
    const segments = this.roadSegments;
    const onRoad = this.roadGrid.some(x, z, 0, function withinRoad(segment) {
      const offset = segment * 5;
      const [closestX, closestZ] = closestOnSegment(
        x,
        z,
        segments[offset] ?? 0,
        segments[offset + 1] ?? 0,
        segments[offset + 2] ?? 0,
        segments[offset + 3] ?? 0,
      );
      return Math.hypot(x - closestX, z - closestZ) <= (segments[offset + 4] ?? 0);
    });
    if (onRoad) return "road";
    const { areas } = this.data;
    const onGrass = this.parkGrid.some(x, z, 0, function withinPark(area) {
      const outline = areas[area]?.outline;
      return outline !== undefined && polygonContains(outline, x, z);
    });
    return onGrass ? "grass" : "sidewalk";
  }

  sampleEdge(edgeIndex: number, distance: number, forward: boolean): RoadSample {
    const edge = this.edges[edgeIndex];
    if (edge === undefined) return { x: 0, z: 0, directionX: 0, directionZ: -1 };
    const along = Math.max(0, Math.min(edge.length, forward ? distance : edge.length - distance));
    let segment = 0;
    while (segment < edge.distances.length - 2 && (edge.distances[segment + 1] ?? 0) < along) {
      segment += 1;
    }
    const startX = edge.points[segment * 2] ?? 0;
    const startZ = edge.points[segment * 2 + 1] ?? 0;
    const endX = edge.points[segment * 2 + 2] ?? startX;
    const endZ = edge.points[segment * 2 + 3] ?? startZ;
    const segmentStart = edge.distances[segment] ?? 0;
    const segmentLength = Math.max(1e-6, (edge.distances[segment + 1] ?? 0) - segmentStart);
    const amount = (along - segmentStart) / segmentLength;
    const sign = forward ? 1 : -1;
    return {
      x: startX + (endX - startX) * amount,
      z: startZ + (endZ - startZ) * amount,
      directionX: ((endX - startX) / segmentLength) * sign,
      directionZ: ((endZ - startZ) / segmentLength) * sign,
    };
  }

  randomRoadSpot(random: () => number, laneFraction: number): RoadSpot {
    const total = this.edgeTotals.at(-1) ?? 0;
    const target = random() * total;
    let low = 0;
    let high = this.edgeTotals.length - 1;
    while (low < high) {
      const middle = (low + high) >> 1;
      if ((this.edgeTotals[middle] ?? 0) < target) low = middle + 1;
      else high = middle;
    }
    const edge = this.edges[low];
    if (edge === undefined) return { x: 0, z: 0, heading: 0, edge: 0, distance: 0, forward: true };
    const forward = edge.oneway === 0 ? random() < 0.5 : edge.oneway > 0;
    const distance = edge.length * (0.15 + random() * 0.7);
    const sample = this.sampleEdge(low, distance, forward);
    const lateral = (random() * 2 - 1) * edge.halfWidth * laneFraction;
    return {
      x: sample.x - sample.directionZ * lateral,
      z: sample.z + sample.directionX * lateral,
      heading: Math.atan2(sample.directionX, sample.directionZ),
      edge: low,
      distance,
      forward,
    };
  }

  nearestRoad(x: number, z: number): RoadSpot {
    let best: RoadSpot = { x, z, heading: 0, edge: 0, distance: 0, forward: true };
    let bestDistance = Infinity;
    for (const edge of this.edges) {
      for (let index = 0; index + 3 < edge.points.length; index += 2) {
        const startX = edge.points[index] ?? 0;
        const startZ = edge.points[index + 1] ?? 0;
        const [closestX, closestZ] = closestOnSegment(
          x,
          z,
          startX,
          startZ,
          edge.points[index + 2] ?? 0,
          edge.points[index + 3] ?? 0,
        );
        const distance = Math.hypot(x - closestX, z - closestZ);
        if (distance >= bestDistance) continue;
        bestDistance = distance;
        const along =
          (edge.distances[index / 2] ?? 0) + Math.hypot(closestX - startX, closestZ - startZ);
        const forward = edge.oneway >= 0;
        const travelled = forward ? along : edge.length - along;
        const sample = this.sampleEdge(edge.index, travelled, forward);
        best = {
          x: closestX,
          z: closestZ,
          heading: Math.atan2(sample.directionX, sample.directionZ),
          edge: edge.index,
          distance: travelled,
          forward,
        };
      }
    }
    return best;
  }

  private buildGraph(): { readonly nodes: RoadNode[]; readonly edges: RoadEdge[] } {
    const nodeIndex = new Map<string, number>();
    const positions: (readonly [number, number])[] = [];
    const exits: RoadExit[][] = [];
    function nodeAt(x: number, z: number): number {
      const key = `${String(Math.round(x * 10))}:${String(Math.round(z * 10))}`;
      const existing = nodeIndex.get(key);
      if (existing !== undefined) return existing;
      nodeIndex.set(key, positions.length);
      positions.push([x, z]);
      exits.push([]);
      return positions.length - 1;
    }
    const edges: RoadEdge[] = [];
    for (const road of this.data.roads) {
      if (road.kind === "plaza" || road.line.length < 4) continue;
      const distances = [0];
      for (let index = 2; index < road.line.length; index += 2) {
        distances.push(
          (distances.at(-1) ?? 0) +
            Math.hypot(
              (road.line[index] ?? 0) - (road.line[index - 2] ?? 0),
              (road.line[index + 1] ?? 0) - (road.line[index - 1] ?? 0),
            ),
        );
      }
      const length = distances.at(-1) ?? 0;
      if (length < 2) continue;
      const from = nodeAt(road.line[0] ?? 0, road.line[1] ?? 0);
      const to = nodeAt(road.line.at(-2) ?? 0, road.line.at(-1) ?? 0);
      const index = edges.length;
      edges.push({
        index,
        from,
        to,
        points: road.line,
        distances,
        length,
        oneway: road.oneway,
        halfWidth: road.width / 2,
        kind: road.kind,
      });
      if (road.oneway >= 0) exits[from]?.push({ edge: index, forward: true });
      if (road.oneway <= 0) exits[to]?.push({ edge: index, forward: false });
    }
    const nodes = positions.map(([x, z], index): RoadNode => ({ x, z, exits: exits[index] ?? [] }));
    return { nodes, edges };
  }
}

export async function loadCityMap(url: string): Promise<CityMap> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`City map failed to load: ${String(response.status)}`);
  const buffer = await response.arrayBuffer();
  return new CityMap(decodeCityMap(new DataView(buffer)));
}
