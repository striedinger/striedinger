const streetSpacing = 50;
export const firstSceneryStreet = 27;
export const lastSceneryStreet = 66;
export const firstDrivableStreet = 33;
export const lastDrivableStreet = 59;
export const westDrivableAvenueX = -110;
export const eastDrivableAvenueX = 220;

export interface Avenue {
  readonly x: number;
  readonly halfWidth: number;
  readonly drivable: boolean;
  readonly reachesPark: boolean;
}

export const avenues: readonly Avenue[] = [
  { x: -330, halfWidth: 12, drivable: false, reachesPark: true },
  { x: -220, halfWidth: 12, drivable: false, reachesPark: true },
  { x: -110, halfWidth: 13, drivable: true, reachesPark: true },
  { x: 0, halfWidth: 13, drivable: true, reachesPark: false },
  { x: 110, halfWidth: 13, drivable: true, reachesPark: false },
  { x: 220, halfWidth: 13, drivable: true, reachesPark: true },
  { x: 275, halfWidth: 9, drivable: false, reachesPark: true },
  { x: 330, halfWidth: 14, drivable: false, reachesPark: true },
  { x: 385, halfWidth: 10, drivable: false, reachesPark: true },
  { x: 440, halfWidth: 11, drivable: false, reachesPark: true },
];

const wideStreets = new Set([34, 42, 57, 59]);

export function streetZ(street: number): number {
  return -(street - 42) * streetSpacing;
}

export function streetHalfWidth(street: number): number {
  return wideStreets.has(street) ? 12 : 8;
}

export function nearestStreet(z: number): number {
  return Math.round(42 - z / streetSpacing);
}

export const parkSouthZ = streetZ(lastDrivableStreet) - streetHalfWidth(lastDrivableStreet);

export const broadwayPoints: readonly (readonly [number, number])[] = [
  [110, streetZ(34)],
  [0, streetZ(45)],
  [-110, streetZ(59)],
];

export const broadwayHalfWidth = 11;

interface RoadSegment {
  readonly startX: number;
  readonly startZ: number;
  readonly endX: number;
  readonly endZ: number;
  readonly halfWidth: number;
  readonly deltaX: number;
  readonly deltaZ: number;
  readonly lengthSquared: number;
}

function createRoadSegment(
  startX: number,
  startZ: number,
  endX: number,
  endZ: number,
  halfWidth: number,
): RoadSegment {
  const deltaX = endX - startX;
  const deltaZ = endZ - startZ;
  return {
    startX,
    startZ,
    endX,
    endZ,
    halfWidth,
    deltaX,
    deltaZ,
    lengthSquared: deltaX * deltaX + deltaZ * deltaZ,
  };
}

function createDrivableRoads(): RoadSegment[] {
  const roads: RoadSegment[] = [];
  const southStreetEdge = streetZ(firstDrivableStreet) + streetHalfWidth(firstDrivableStreet);
  const northStreetEdge = streetZ(lastDrivableStreet) - streetHalfWidth(lastDrivableStreet);
  for (const avenue of avenues) {
    if (!avenue.drivable) continue;
    roads.push(
      createRoadSegment(
        avenue.x,
        southStreetEdge - avenue.halfWidth,
        avenue.x,
        northStreetEdge + avenue.halfWidth,
        avenue.halfWidth,
      ),
    );
  }
  for (let street = firstDrivableStreet; street <= lastDrivableStreet; street += 1) {
    roads.push(
      createRoadSegment(
        westDrivableAvenueX,
        streetZ(street),
        eastDrivableAvenueX,
        streetZ(street),
        streetHalfWidth(street),
      ),
    );
  }
  for (let index = 0; index < broadwayPoints.length - 1; index += 1) {
    const start = broadwayPoints[index];
    const end = broadwayPoints[index + 1];
    if (start === undefined || end === undefined) continue;
    roads.push(createRoadSegment(start[0], start[1], end[0], end[1], broadwayHalfWidth));
  }
  return roads;
}

const drivableRoads: readonly RoadSegment[] = createDrivableRoads();

interface SegmentProjection {
  readonly distance: number;
  readonly pointX: number;
  readonly pointZ: number;
}

function projectOntoSegment(segment: RoadSegment, x: number, z: number): SegmentProjection {
  const raw =
    ((x - segment.startX) * segment.deltaX + (z - segment.startZ) * segment.deltaZ) /
    segment.lengthSquared;
  const amount = Math.min(1, Math.max(0, raw));
  const pointX = segment.startX + segment.deltaX * amount;
  const pointZ = segment.startZ + segment.deltaZ * amount;
  return { distance: Math.hypot(x - pointX, z - pointZ), pointX, pointZ };
}

export interface RoadProbe {
  readonly clearance: number;
  readonly centerX: number;
  readonly centerZ: number;
}

export function probeRoads(x: number, z: number): RoadProbe {
  let clearance = Number.POSITIVE_INFINITY;
  let centerX = 0;
  let centerZ = 0;
  for (const road of drivableRoads) {
    const projection = projectOntoSegment(road, x, z);
    const outside = projection.distance - road.halfWidth;
    if (outside < clearance) {
      clearance = outside;
      centerX = projection.pointX;
      centerZ = projection.pointZ;
    }
  }
  return { clearance, centerX, centerZ };
}

export interface WallContact {
  readonly normalX: number;
  readonly normalZ: number;
  readonly depth: number;
}

export function findWallContact(x: number, z: number, radius: number): WallContact | null {
  const probe = probeRoads(x, z);
  const depth = probe.clearance + radius;
  if (depth <= 0) return null;
  const offsetX = x - probe.centerX;
  const offsetZ = z - probe.centerZ;
  const length = Math.hypot(offsetX, offsetZ);
  if (length === 0) return { normalX: 1, normalZ: 0, depth };
  return { normalX: offsetX / length, normalZ: offsetZ / length, depth };
}

export interface RouteSegment {
  readonly startX: number;
  readonly startZ: number;
  readonly length: number;
  readonly directionX: number;
  readonly directionZ: number;
  readonly startDistance: number;
  readonly halfWidth: number;
}

const routeCorners: readonly (readonly [number, number, number])[] = [
  [0, streetZ(46), 13],
  [0, streetZ(57), 12],
  [220, streetZ(57), 13],
  [220, streetZ(34), 12],
  [110, streetZ(34), broadwayHalfWidth],
  [0, streetZ(45), 13],
];

function createRoute(): RouteSegment[] {
  const segments: RouteSegment[] = [];
  let startDistance = 0;
  routeCorners.forEach(function addSegment(corner, index) {
    const next = routeCorners[(index + 1) % routeCorners.length] ?? corner;
    const deltaX = next[0] - corner[0];
    const deltaZ = next[1] - corner[1];
    const length = Math.hypot(deltaX, deltaZ);
    segments.push({
      startX: corner[0],
      startZ: corner[1],
      length,
      directionX: deltaX / length,
      directionZ: deltaZ / length,
      startDistance,
      halfWidth: corner[2],
    });
    startDistance += length;
  });
  return segments;
}

export const routeSegments: readonly RouteSegment[] = createRoute();

export const lapLength = routeSegments.reduce(function sum(total, segment) {
  return total + segment.length;
}, 0);

export const startLineZ = streetZ(46);

export interface RoutePoint {
  readonly x: number;
  readonly z: number;
  readonly directionX: number;
  readonly directionZ: number;
  readonly halfWidth: number;
  readonly segmentIndex: number;
}

function wrapLapDistance(distance: number): number {
  return ((distance % lapLength) + lapLength) % lapLength;
}

export function routePointAt(distance: number): RoutePoint {
  const wrapped = wrapLapDistance(distance);
  let segmentIndex = routeSegments.length - 1;
  for (let index = 0; index < routeSegments.length; index += 1) {
    const segment = routeSegments[index];
    if (segment !== undefined && wrapped <= segment.startDistance + segment.length) {
      segmentIndex = index;
      break;
    }
  }
  const segment = routeSegmentAt(segmentIndex);
  const along = Math.min(segment.length, wrapped - segment.startDistance);
  return {
    x: segment.startX + segment.directionX * along,
    z: segment.startZ + segment.directionZ * along,
    directionX: segment.directionX,
    directionZ: segment.directionZ,
    halfWidth: segment.halfWidth,
    segmentIndex,
  };
}

export function routeSegmentAt(index: number): RouteSegment {
  const count = routeSegments.length;
  const segment = routeSegments[((index % count) + count) % count];
  if (segment === undefined) throw new RangeError("Route has no segments");
  return segment;
}

export interface TrackProgress {
  readonly segmentIndex: number;
  readonly distance: number;
  readonly lap: number;
}

function projectOntoRoute(segment: RouteSegment, x: number, z: number) {
  const along = Math.min(
    segment.length,
    Math.max(
      0,
      (x - segment.startX) * segment.directionX + (z - segment.startZ) * segment.directionZ,
    ),
  );
  const offset = Math.hypot(
    x - segment.startX - segment.directionX * along,
    z - segment.startZ - segment.directionZ * along,
  );
  return { along, offset };
}

export function advanceProgress(progress: TrackProgress, x: number, z: number): TrackProgress {
  let bestIndex = progress.segmentIndex;
  let bestAlong = 0;
  let bestOffset = Number.POSITIVE_INFINITY;
  for (let shift = -1; shift <= 1; shift += 1) {
    const index = (progress.segmentIndex + shift + routeSegments.length) % routeSegments.length;
    const projection = projectOntoRoute(routeSegmentAt(index), x, z);
    if (projection.offset < bestOffset - 0.01) {
      bestOffset = projection.offset;
      bestIndex = index;
      bestAlong = projection.along;
    }
  }
  const distance = routeSegmentAt(bestIndex).startDistance + bestAlong;
  let { lap } = progress;
  if (progress.distance > lapLength * 0.75 && distance < lapLength * 0.25) lap += 1;
  else if (progress.distance < lapLength * 0.25 && distance > lapLength * 0.75) lap -= 1;
  return { segmentIndex: bestIndex, distance, lap };
}

export function createProgress(x: number, z: number): TrackProgress {
  let best: TrackProgress = { segmentIndex: 0, distance: 0, lap: 0 };
  let bestOffset = Number.POSITIVE_INFINITY;
  routeSegments.forEach(function compare(segment, index) {
    const projection = projectOntoRoute(segment, x, z);
    if (projection.offset < bestOffset) {
      bestOffset = projection.offset;
      best = { segmentIndex: index, distance: segment.startDistance + projection.along, lap: 0 };
    }
  });
  return best.distance > lapLength / 2 ? { ...best, lap: -1 } : best;
}

export function totalProgress(progress: TrackProgress): number {
  return progress.lap * lapLength + progress.distance;
}

export interface Ramp {
  readonly x: number;
  readonly z: number;
  readonly directionX: number;
  readonly directionZ: number;
  readonly length: number;
  readonly halfWidth: number;
  readonly height: number;
}

export const ramps: readonly Ramp[] = [
  {
    x: -6,
    z: streetZ(51) + 25,
    directionX: 0,
    directionZ: -1,
    length: 11,
    halfWidth: 5,
    height: 2.4,
  },
  {
    x: 226,
    z: streetZ(45) - 20,
    directionX: 0,
    directionZ: 1,
    length: 11,
    halfWidth: 5,
    height: 2.4,
  },
  {
    x: 214,
    z: streetZ(38) - 20,
    directionX: 0,
    directionZ: 1,
    length: 11,
    halfWidth: 5,
    height: 2.4,
  },
];

export function groundHeightAt(x: number, z: number): number {
  for (const ramp of ramps) {
    const along = (x - ramp.x) * ramp.directionX + (z - ramp.z) * ramp.directionZ;
    if (along < 0 || along > ramp.length) continue;
    const across = Math.abs((x - ramp.x) * -ramp.directionZ + (z - ramp.z) * ramp.directionX);
    if (across > ramp.halfWidth) continue;
    return (along / ramp.length) * ramp.height;
  }
  return 0;
}
