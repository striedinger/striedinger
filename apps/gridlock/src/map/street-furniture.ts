import type { CityMapData, RoadKind } from "./map-format";

import { createSeededRandom, randomBetween } from "../engine/seeded-random";

interface StreetLight {
  readonly x: number;
  readonly z: number;
  readonly armX: number;
  readonly armZ: number;
}

interface OrientedSpot {
  readonly x: number;
  readonly z: number;
  readonly heading: number;
}

interface StreetTree {
  readonly x: number;
  readonly z: number;
  readonly size: number;
  readonly park: boolean;
}

interface StreetSpot {
  readonly x: number;
  readonly z: number;
}

interface StreetPost {
  readonly x: number;
  readonly z: number;
  readonly radius: number;
}

export interface StreetFurniture {
  readonly lights: readonly StreetLight[];
  readonly hydrants: readonly StreetSpot[];
  readonly carts: readonly OrientedSpot[];
  readonly signals: readonly OrientedSpot[];
  readonly trees: readonly StreetTree[];
  readonly subwayGlobes: readonly StreetSpot[];
  readonly steamStacks: readonly StreetSpot[];
  readonly benches: readonly OrientedSpot[];
  readonly parkedCars: readonly OrientedSpot[];
  readonly posts: readonly StreetPost[];
}

interface FurnitureEdge {
  readonly index: number;
  readonly length: number;
  readonly halfWidth: number;
  readonly kind: RoadKind;
}

interface FurnitureSample {
  readonly x: number;
  readonly z: number;
  readonly directionX: number;
  readonly directionZ: number;
}

interface FurnitureSite {
  readonly data: CityMapData;
  readonly edges: readonly FurnitureEdge[];
  readonly surfaceAt: (x: number, z: number) => string;
  readonly sampleEdge: (edge: number, distance: number, forward: boolean) => FurnitureSample;
  readonly touchesWall: (x: number, z: number, radius: number) => boolean;
}

interface SidewalkSpot extends FurnitureSample {
  readonly inwardX: number;
  readonly inwardZ: number;
  readonly kind: RoadKind;
}

const parkTreeLimit = 3200;

function alongSidewalks(
  site: FurnitureSite,
  spacing: number,
  phase: number,
  visit: (spot: SidewalkSpot) => void,
): void {
  for (const edge of site.edges) {
    if (edge.kind === "plaza" || edge.kind === "ramp" || edge.length < spacing * 0.6) continue;
    const count = Math.max(1, Math.floor(edge.length / spacing));
    for (let index = 0; index < count; index += 1) {
      const side = (index + edge.index + phase) % 2 === 0 ? 1 : -1;
      const sample = site.sampleEdge(edge.index, ((index + 0.5) / count) * edge.length, true);
      const outwardX = -sample.directionZ * side;
      const outwardZ = sample.directionX * side;
      const x = sample.x + outwardX * (edge.halfWidth + 1.3);
      const z = sample.z + outwardZ * (edge.halfWidth + 1.3);
      if (site.surfaceAt(x, z) === "road" || site.touchesWall(x, z, 0.9)) continue;
      visit({ ...sample, x, z, inwardX: -outwardX, inwardZ: -outwardZ, kind: edge.kind });
    }
  }
}

function cornerNear(site: FurnitureSite, x: number, z: number): OrientedSpot | null {
  for (let distance = 4; distance <= 18; distance += 2) {
    for (let step = 0; step < 8; step += 1) {
      const angle = ((step + 0.5) / 8) * Math.PI * 2;
      const cornerX = x + Math.cos(angle) * distance;
      const cornerZ = z + Math.sin(angle) * distance;
      if (site.surfaceAt(cornerX, cornerZ) === "road") continue;
      if (site.touchesWall(cornerX, cornerZ, 0.8)) continue;
      return { x: cornerX, z: cornerZ, heading: Math.atan2(x - cornerX, z - cornerZ) };
    }
  }
  return null;
}

function outlineBox(outline: readonly number[]): readonly [number, number, number, number] {
  let minimumX = Infinity;
  let maximumX = -Infinity;
  let minimumZ = Infinity;
  let maximumZ = -Infinity;
  for (let index = 0; index < outline.length; index += 2) {
    minimumX = Math.min(minimumX, outline[index] ?? 0);
    maximumX = Math.max(maximumX, outline[index] ?? 0);
    minimumZ = Math.min(minimumZ, outline[index + 1] ?? 0);
    maximumZ = Math.max(maximumZ, outline[index + 1] ?? 0);
  }
  return [minimumX, minimumZ, maximumX, maximumZ];
}

function plantParks(site: FurnitureSite, random: () => number): StreetTree[] {
  const trees: StreetTree[] = [];
  let planted = 0;
  for (const area of site.data.areas) {
    if (area.kind !== "park") continue;
    const [minimumX, minimumZ, maximumX, maximumZ] = outlineBox(area.outline);
    const attempts = Math.min(400, ((maximumX - minimumX) * (maximumZ - minimumZ)) / 260);
    for (let attempt = 0; attempt < attempts && planted < parkTreeLimit; attempt += 1) {
      const x = randomBetween(random, minimumX, maximumX);
      const z = randomBetween(random, minimumZ, maximumZ);
      if (site.surfaceAt(x, z) !== "grass") continue;
      trees.push({ x, z, size: randomBetween(random, 2.8, 5.2), park: true });
      planted += 1;
    }
  }
  return trees;
}

function placeSteamStacks(site: FurnitureSite, random: () => number): StreetSpot[] {
  const stacks: StreetSpot[] = [];
  const avenues = site.edges.filter(function isLongAvenue(edge) {
    return edge.kind === "avenue" && edge.length > 60;
  });
  for (let index = 0; index < 22 && avenues.length > 0; index += 1) {
    const edge = avenues[Math.floor(random() * avenues.length)];
    if (edge === undefined) continue;
    const sample = site.sampleEdge(edge.index, edge.length * randomBetween(random, 0.3, 0.7), true);
    const across = randomBetween(random, -0.5, 0.5) * edge.halfWidth;
    stacks.push({
      x: sample.x - sample.directionZ * across,
      z: sample.z + sample.directionX * across,
    });
  }
  return stacks;
}

function parkCars(site: FurnitureSite, random: () => number): OrientedSpot[] {
  const cars: OrientedSpot[] = [];
  for (const edge of site.edges) {
    if (edge.kind !== "street" || edge.halfWidth < 4 || edge.length < 34) continue;
    const sides = edge.halfWidth >= 5 ? [-1, 1] : [edge.index % 2 === 0 ? 1 : -1];
    const curb = edge.halfWidth - 1.15;
    for (const side of sides) {
      for (let along = 13; along < edge.length - 13; along += randomBetween(random, 5.8, 7)) {
        if (random() > 0.55) continue;
        const sample = site.sampleEdge(edge.index, along, true);
        const x = sample.x - sample.directionZ * side * curb;
        const z = sample.z + sample.directionX * side * curb;
        if (site.surfaceAt(x, z) !== "road" || site.touchesWall(x, z, 2.4)) continue;
        cars.push({ x, z, heading: Math.atan2(sample.directionX, sample.directionZ) });
      }
    }
  }
  return cars;
}

export function planStreetFurniture(site: FurnitureSite): StreetFurniture {
  const random = createSeededRandom(4242);
  const lights: StreetLight[] = [];
  alongSidewalks(site, 58, 0, function placeLight(spot) {
    lights.push({ x: spot.x, z: spot.z, armX: spot.inwardX, armZ: spot.inwardZ });
  });
  const hydrants: StreetSpot[] = [];
  const carts: OrientedSpot[] = [];
  const benches: OrientedSpot[] = [];
  alongSidewalks(site, 70, 1, function placeHydrant(spot) {
    hydrants.push({ x: spot.x - spot.inwardX * 0.3, z: spot.z - spot.inwardZ * 0.3 });
    const heading = Math.atan2(spot.directionX, spot.directionZ);
    const roll = random();
    if (spot.kind === "avenue" && roll < 0.2) {
      carts.push({
        x: spot.x + spot.directionX * 9 + spot.inwardX * 0.6,
        z: spot.z + spot.directionZ * 9 + spot.inwardZ * 0.6,
        heading,
      });
    } else if (roll > 0.72) {
      const x = spot.x - spot.directionX * 12 - spot.inwardX * 0.4;
      const z = spot.z - spot.directionZ * 12 - spot.inwardZ * 0.4;
      if (site.surfaceAt(x, z) !== "road" && !site.touchesWall(x, z, 1.2)) {
        benches.push({ x, z, heading });
      }
    }
  });
  const signals: OrientedSpot[] = [];
  const trees: StreetTree[] = [];
  const subwayGlobes: StreetSpot[] = [];
  for (const point of site.data.points) {
    if (point.kind === "signal") {
      const corner = cornerNear(site, point.x, point.z);
      if (corner !== null) signals.push(corner);
    } else if (point.kind === "tree") {
      trees.push({
        x: point.x,
        z: point.z,
        size: randomBetween(random, 1.9, 2.8),
        park: site.surfaceAt(point.x, point.z) === "grass",
      });
    } else {
      subwayGlobes.push({ x: point.x, z: point.z });
    }
  }
  trees.push(...plantParks(site, random));
  const steamStacks = placeSteamStacks(site, random);
  const parkedCars = parkCars(site, random);
  const posts: StreetPost[] = [
    ...lights.map((light) => ({ x: light.x, z: light.z, radius: 0.28 })),
    ...hydrants.map((hydrant) => ({ x: hydrant.x, z: hydrant.z, radius: 0.36 })),
    ...signals.map((signal) => ({ x: signal.x, z: signal.z, radius: 0.26 })),
    ...trees.map((tree) => ({ x: tree.x, z: tree.z, radius: tree.park ? 0.55 : 0.38 })),
    ...subwayGlobes.map((globe) => ({ x: globe.x, z: globe.z, radius: 0.2 })),
    ...steamStacks.map((stack) => ({ x: stack.x, z: stack.z, radius: 0.9 })),
    ...carts.flatMap((cart) =>
      [-0.65, 0.65].map((offset) => ({
        x: cart.x + Math.sin(cart.heading) * offset,
        z: cart.z + Math.cos(cart.heading) * offset,
        radius: 0.85,
      })),
    ),
    ...parkedCars.flatMap((car) =>
      [-1.25, 0, 1.25].map((offset) => ({
        x: car.x + Math.sin(car.heading) * offset,
        z: car.z + Math.cos(car.heading) * offset,
        radius: 0.92,
      })),
    ),
    ...benches.flatMap((bench) =>
      [-0.6, 0.6].map((offset) => ({
        x: bench.x + Math.sin(bench.heading) * offset,
        z: bench.z + Math.cos(bench.heading) * offset,
        radius: 0.4,
      })),
    ),
  ];
  return {
    lights,
    hydrants,
    carts,
    signals,
    trees,
    subwayGlobes,
    steamStacks,
    benches,
    parkedCars,
    posts,
  };
}
