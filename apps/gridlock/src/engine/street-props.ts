import {
  AdditiveBlending,
  BoxGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  IcosahedronGeometry,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  PlaneGeometry,
  SphereGeometry,
  type BufferGeometry,
  type Material,
} from "three";

import type { ReadonlyValue } from "../lib/values";
import type { CityMap, RoadSample } from "../map/city-map";
import type { SceneTarget } from "./scene-target";

import { groundLevels } from "./city-ground";
import { createGlowTexture, createStripeTexture } from "./city-textures";
import { createSeededRandom, randomBetween, type RandomSource } from "./seeded-random";

export interface RooftopSpot {
  readonly x: number;
  readonly z: number;
  readonly height: number;
  readonly waterTower: boolean;
}

interface Placement {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly rotationY?: number;
  readonly scaleX?: number;
  readonly scaleY?: number;
  readonly scaleZ?: number;
  readonly hsl?: readonly [number, number, number];
}

const propChunkSize = 800;

function addInstances<Geometry extends BufferGeometry, Surface extends Material>(
  scene: SceneTarget,
  geometry: ReadonlyValue<Geometry>,
  material: ReadonlyValue<Surface>,
  placements: readonly Placement[],
  shadows: boolean,
): void {
  const chunks = new Map<string, Placement[]>();
  for (const placement of placements) {
    const key = `${String(Math.floor(placement.x / propChunkSize))}:${String(Math.floor(placement.z / propChunkSize))}`;
    const chunk = chunks.get(key);
    if (chunk === undefined) chunks.set(key, [placement]);
    else chunk.push(placement);
  }
  const dummy = new Object3D();
  const tint = new Color();
  for (const chunk of chunks.values()) {
    const mesh = new InstancedMesh(geometry, material, chunk.length);
    chunk.forEach(function writeInstance(placement, index) {
      dummy.position.set(placement.x, placement.y, placement.z);
      dummy.rotation.set(0, placement.rotationY ?? 0, 0);
      dummy.scale.set(placement.scaleX ?? 1, placement.scaleY ?? 1, placement.scaleZ ?? 1);
      dummy.updateMatrix();
      mesh.setMatrixAt(index, dummy.matrix);
      if (placement.hsl !== undefined) mesh.setColorAt(index, tint.setHSL(...placement.hsl));
    });
    mesh.castShadow = shadows;
    mesh.receiveShadow = shadows;
    mesh.computeBoundingSphere();
    scene.add(mesh);
  }
}

interface SidewalkSpot extends RoadSample {
  readonly inwardX: number;
  readonly inwardZ: number;
  readonly kind: string;
}

function alongSidewalks(map: CityMap, spacing: number, visit: (spot: SidewalkSpot) => void): void {
  for (const edge of map.edges) {
    if (edge.kind === "plaza" || edge.kind === "ramp" || edge.length < spacing * 0.6) continue;
    const count = Math.max(1, Math.floor(edge.length / spacing));
    for (let index = 0; index < count; index += 1) {
      const side = (index + edge.index) % 2 === 0 ? 1 : -1;
      const sample = map.sampleEdge(edge.index, ((index + 0.5) / count) * edge.length, true);
      const outwardX = -sample.directionZ * side;
      const outwardZ = sample.directionX * side;
      const x = sample.x + outwardX * (edge.halfWidth + 1.3);
      const z = sample.z + outwardZ * (edge.halfWidth + 1.3);
      if (map.surfaceAt(x, z) === "road" || map.contacts(x, z, 0.9).length > 0) continue;
      visit({ ...sample, x, z, inwardX: -outwardX, inwardZ: -outwardZ, kind: edge.kind });
    }
  }
}

function addStreetLights(scene: SceneTarget, map: CityMap): void {
  const poles: Placement[] = [];
  const arms: Placement[] = [];
  const heads: Placement[] = [];
  const pools: Placement[] = [];
  function light(x: number, z: number, armX: number, armZ: number): void {
    const rotationY = Math.atan2(armX, armZ);
    poles.push({ x, y: 4.5, z });
    arms.push({ x: x + armX * 1.6, y: 8.85, z: z + armZ * 1.6, rotationY });
    heads.push({ x: x + armX * 3.2, y: 8.55, z: z + armZ * 3.2, rotationY });
    pools.push({
      x: x + armX * 3.6,
      y: groundLevels.marking + 0.02,
      z: z + armZ * 3.6,
      scaleX: 15,
      scaleY: 15,
      scaleZ: 1,
    });
  }
  alongSidewalks(map, 58, function placeLight(spot) {
    light(spot.x, spot.z, spot.inwardX, spot.inwardZ);
  });
  const steel = new MeshLambertMaterial({ color: 0x3c4148 });
  addInstances(scene, new CylinderGeometry(0.16, 0.22, 9, 5), steel, poles, false);
  addInstances(scene, new BoxGeometry(0.18, 0.18, 3.3), steel, arms, false);
  addInstances(
    scene,
    new BoxGeometry(1.2, 0.35, 0.7),
    new MeshBasicMaterial({ color: 0xffe2a8, toneMapped: false }),
    heads,
    false,
  );
  const pool = new PlaneGeometry(1, 1);
  pool.rotateX(-Math.PI / 2);
  addInstances(
    scene,
    pool,
    new MeshBasicMaterial({
      map: createGlowTexture(),
      color: 0xffb35c,
      transparent: true,
      opacity: 0.35,
      blending: AdditiveBlending,
      depthWrite: false,
    }),
    pools,
    false,
  );
}

function cornerNear(map: CityMap, x: number, z: number): readonly [number, number] | null {
  for (let distance = 4; distance <= 18; distance += 2) {
    for (let step = 0; step < 8; step += 1) {
      const angle = ((step + 0.5) / 8) * Math.PI * 2;
      const cornerX = x + Math.cos(angle) * distance;
      const cornerZ = z + Math.sin(angle) * distance;
      if (map.surfaceAt(cornerX, cornerZ) === "road") continue;
      if (map.contacts(cornerX, cornerZ, 0.8).length > 0) continue;
      return [cornerX, cornerZ];
    }
  }
  return null;
}

function addTrafficSignals(
  scene: SceneTarget,
  map: CityMap,
  random: RandomSource,
  shadows: boolean,
): void {
  const poles: Placement[] = [];
  const housings: Placement[] = [];
  const red: Placement[] = [];
  const green: Placement[] = [];
  for (const point of map.data.points) {
    if (point.kind !== "signal") continue;
    const corner = cornerNear(map, point.x, point.z);
    if (corner === null) continue;
    const [x, z] = corner;
    poles.push({ x, y: 3.5, z });
    housings.push({ x, y: 6.6, z });
    const lamp = random() < 0.5 ? red : green;
    lamp.push({ x: x - 0.55, y: random() < 0.5 ? 7.3 : 6.1, z }, { x, y: 6.7, z: z - 0.55 });
  }
  addInstances(
    scene,
    new CylinderGeometry(0.14, 0.18, 7, 6),
    new MeshLambertMaterial({ color: 0x2c4a2c }),
    poles,
    shadows,
  );
  addInstances(
    scene,
    new BoxGeometry(1, 2.4, 1),
    new MeshLambertMaterial({ color: 0xd8b41a }),
    housings,
    shadows,
  );
  const lampGeometry = new SphereGeometry(0.32, 8, 6);
  addInstances(
    scene,
    lampGeometry,
    new MeshBasicMaterial({ color: 0xff3b2f, toneMapped: false }),
    red,
    false,
  );
  addInstances(
    scene,
    lampGeometry,
    new MeshBasicMaterial({ color: 0x3dff8b, toneMapped: false }),
    green,
    false,
  );
}

function addTrees(scene: SceneTarget, map: CityMap, random: RandomSource, shadows: boolean): void {
  const crowns: Placement[] = [];
  const trunks: Placement[] = [];
  function tree(x: number, z: number, size: number): void {
    crowns.push({
      x,
      y: size * 1.7 + 0.2,
      z,
      scaleX: size,
      scaleY: size * 1.1,
      scaleZ: size,
      rotationY: random() * 6,
      hsl: [
        randomBetween(random, 0.22, 0.33),
        randomBetween(random, 0.4, 0.6),
        randomBetween(random, 0.28, 0.42),
      ],
    });
    trunks.push({ x, y: size * 0.55, z, scaleY: size });
  }
  for (const point of map.data.points) {
    if (point.kind === "tree") tree(point.x, point.z, randomBetween(random, 1.9, 2.8));
  }
  let planted = 0;
  for (const area of map.data.areas) {
    if (area.kind !== "park") continue;
    const { outline } = area;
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
    const attempts = Math.min(400, ((maximumX - minimumX) * (maximumZ - minimumZ)) / 260);
    for (let attempt = 0; attempt < attempts && planted < 3200; attempt += 1) {
      const x = randomBetween(random, minimumX, maximumX);
      const z = randomBetween(random, minimumZ, maximumZ);
      if (map.surfaceAt(x, z) !== "grass") continue;
      tree(x, z, randomBetween(random, 2.8, 5.2));
      planted += 1;
    }
  }
  const crownMaterial = new MeshLambertMaterial({ color: 0xffffff, flatShading: true });
  addInstances(scene, new IcosahedronGeometry(1, 0), crownMaterial, crowns, shadows);
  addInstances(
    scene,
    new CylinderGeometry(0.3, 0.42, 1.1, 6),
    new MeshLambertMaterial({ color: 0x5b4030 }),
    trunks,
    shadows,
  );
}

function addRooftops(
  scene: SceneTarget,
  rooftops: readonly RooftopSpot[],
  random: RandomSource,
  shadows: boolean,
): void {
  const tanks: Placement[] = [];
  const roofs: Placement[] = [];
  const legs: Placement[] = [];
  const units: Placement[] = [];
  for (const spot of rooftops) {
    const x = spot.x + randomBetween(random, -4, 4);
    const z = spot.z + randomBetween(random, -4, 4);
    if (spot.waterTower) {
      for (const [offsetX, offsetZ] of [
        [-1.6, -1.6],
        [1.6, -1.6],
        [-1.6, 1.6],
        [1.6, 1.6],
      ] as const) {
        legs.push({ x: x + offsetX, y: spot.height + 2.5, z: z + offsetZ });
      }
      tanks.push({ x, y: spot.height + 7.5, z });
      roofs.push({ x, y: spot.height + 11.2, z });
    } else {
      units.push({
        x,
        y: spot.height + 1.2,
        z,
        rotationY: random() * 3,
        scaleX: randomBetween(random, 2, 5),
        scaleZ: randomBetween(random, 2, 4),
      });
    }
  }
  const wood = new MeshLambertMaterial({ color: 0x8a5a3c });
  addInstances(scene, new CylinderGeometry(3, 3, 6, 12), wood, tanks, shadows);
  addInstances(
    scene,
    new ConeGeometry(3.3, 2.4, 12),
    new MeshLambertMaterial({ color: 0x4a3a32 }),
    roofs,
    shadows,
  );
  addInstances(
    scene,
    new CylinderGeometry(0.18, 0.18, 5, 4),
    new MeshLambertMaterial({ color: 0x333333 }),
    legs,
    false,
  );
  addInstances(
    scene,
    new BoxGeometry(1, 2.2, 1),
    new MeshLambertMaterial({ color: 0xa8acb0 }),
    units,
    shadows,
  );
}

function addSubwayGlobes(scene: SceneTarget, map: CityMap): void {
  const posts: Placement[] = [];
  const globes: Placement[] = [];
  for (const point of map.data.points) {
    if (point.kind !== "subway") continue;
    posts.push({ x: point.x, y: 1.6, z: point.z });
    globes.push({ x: point.x, y: 3.4, z: point.z });
  }
  addInstances(
    scene,
    new CylinderGeometry(0.1, 0.12, 3.2, 6),
    new MeshLambertMaterial({ color: 0x1d3a2a }),
    posts,
    false,
  );
  addInstances(
    scene,
    new SphereGeometry(0.45, 12, 8),
    new MeshBasicMaterial({ color: 0x4dff88, toneMapped: false }),
    globes,
    false,
  );
}

function addHydrantsAndCarts(
  scene: SceneTarget,
  map: CityMap,
  random: RandomSource,
  shadows: boolean,
): void {
  const hydrants: Placement[] = [];
  const carts: Placement[] = [];
  const umbrellas: Placement[] = [];
  alongSidewalks(map, 70, function placeHydrant(spot) {
    hydrants.push({ x: spot.x - spot.inwardX * 0.3, y: 0.75, z: spot.z - spot.inwardZ * 0.3 });
    if (spot.kind !== "avenue" || random() > 0.2) return;
    const cartX = spot.x + spot.directionX * 9 + spot.inwardX * 0.6;
    const cartZ = spot.z + spot.directionZ * 9 + spot.inwardZ * 0.6;
    carts.push({
      x: cartX,
      y: 1.1,
      z: cartZ,
      rotationY: Math.atan2(spot.directionX, spot.directionZ),
    });
    umbrellas.push({ x: cartX, y: 3.4, z: cartZ, hsl: [random(), 0.8, 0.55] });
  });
  addInstances(
    scene,
    new CylinderGeometry(0.28, 0.32, 1.1, 8),
    new MeshLambertMaterial({ color: 0xd42b2b }),
    hydrants,
    shadows,
  );
  addInstances(
    scene,
    new BoxGeometry(1.6, 1.4, 2.6),
    new MeshLambertMaterial({ color: 0xc9ced6 }),
    carts,
    shadows,
  );
  addInstances(
    scene,
    new ConeGeometry(1.8, 0.9, 10),
    new MeshLambertMaterial({ color: 0xffffff }),
    umbrellas,
    shadows,
  );
}

function addSteamStacks(
  scene: SceneTarget,
  map: CityMap,
  random: RandomSource,
): (readonly [number, number])[] {
  const vents: (readonly [number, number])[] = [];
  const avenues = map.edges.filter(function isAvenue(edge) {
    return edge.kind === "avenue" && edge.length > 60;
  });
  for (let index = 0; index < 22 && avenues.length > 0; index += 1) {
    const edge = avenues[Math.floor(random() * avenues.length)];
    if (edge === undefined) continue;
    const sample = map.sampleEdge(edge.index, edge.length * randomBetween(random, 0.3, 0.7), true);
    const across = randomBetween(random, -0.5, 0.5) * edge.halfWidth;
    vents.push([sample.x - sample.directionZ * across, sample.z + sample.directionX * across]);
  }
  const texture = createStripeTexture();
  texture.repeat.set(2, 1.2);
  const material = new MeshLambertMaterial({ map: texture });
  for (const [x, z] of vents) {
    const stack = new Mesh(new CylinderGeometry(0.75, 0.9, 3.2, 12, 1, true), material);
    stack.position.set(x, 1.6, z);
    stack.castShadow = true;
    scene.add(stack);
  }
  return vents;
}

export function addStreetProps(
  scene: SceneTarget,
  map: CityMap,
  rooftops: readonly RooftopSpot[],
  shadows: boolean,
): (readonly [number, number])[] {
  const random = createSeededRandom(4242);
  addStreetLights(scene, map);
  addTrafficSignals(scene, map, random, shadows);
  addTrees(scene, map, random, shadows);
  addRooftops(scene, rooftops, random, shadows);
  addSubwayGlobes(scene, map);
  addHydrantsAndCarts(scene, map, random, shadows);
  return addSteamStacks(scene, map, random);
}
