import {
  AdditiveBlending,
  BoxGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  IcosahedronGeometry,
  InstancedMesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  PlaneGeometry,
  SphereGeometry,
  TorusGeometry,
  type BufferGeometry,
  type Material,
} from "three";

import type { ReadonlyValue } from "../lib/values";
import type { CityMap } from "../map/city-map";
import type { SceneTarget } from "./scene-target";

import { groundLevels } from "./city-ground";
import { createGlowTexture, createStripeTexture } from "./city-textures";
import { createSeededRandom, randomBetween, type RandomSource } from "./seeded-random";
import { PartList } from "./toon-parts";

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
const ironGreen = 0x2f3d34;
const lampGlow = new MeshBasicMaterial({ color: 0xffe6b8, toneMapped: false });

function addInstances<Geometry extends BufferGeometry, Surface extends Material>(
  scene: SceneTarget,
  geometry: ReadonlyValue<Geometry>,
  material: ReadonlyValue<Surface>,
  placements: readonly Placement[],
  shadows: boolean,
): void {
  if (placements.length === 0) return;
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

function bakeProp(build: (parts: Readonly<PartList>) => void): BufferGeometry {
  const parts = new PartList();
  build(parts);
  return parts.build().surface;
}

const propMaterial = new MeshLambertMaterial({ vertexColors: true });

function addStreetLights(scene: SceneTarget, map: CityMap, shadows: boolean): void {
  const poles: Placement[] = [];
  const lenses: Placement[] = [];
  const pools: Placement[] = [];
  for (const light of map.furniture.lights) {
    const rotationY = Math.atan2(light.armX, light.armZ);
    poles.push({ x: light.x, y: 0, z: light.z, rotationY });
    lenses.push({ x: light.x, y: 0, z: light.z, rotationY });
    pools.push({
      x: light.x + light.armX * 3.1,
      y: groundLevels.marking + 0.02,
      z: light.z + light.armZ * 3.1,
      scaleX: 13,
      scaleY: 13,
      scaleZ: 1,
    });
  }
  const pole = bakeProp(function buildPole(parts) {
    parts.add(new CylinderGeometry(0.24, 0.3, 1.0, 8), ironGreen, [0, 0.5, 0]);
    parts.add(new CylinderGeometry(0.27, 0.27, 0.12, 8), 0x4a5a50, [0, 1.02, 0]);
    parts.add(new CylinderGeometry(0.09, 0.15, 7.6, 8), 0x55606a, [0, 4.8, 0]);
    parts.addLimb([0, 8.4, 0], [0, 8.85, 0.9], 0.07, 0x55606a);
    parts.addLimb([0, 8.85, 0.9], [0, 8.95, 2.9], 0.06, 0x55606a);
    parts.add(new SphereGeometry(0.5, 12, 8), 0x6b7580, [0, 8.92, 3.15], [0, 0, 0], [0.62, 0.3, 1]);
  });
  addInstances(scene, pole, propMaterial, poles, shadows);
  const lens = new BoxGeometry(0.5, 0.05, 0.7);
  lens.translate(0, 8.78, 3.2);
  addInstances(scene, lens, lampGlow, lenses, false);
  const pool = new PlaneGeometry(1, 1);
  pool.rotateX(-Math.PI / 2);
  addInstances(
    scene,
    pool,
    new MeshBasicMaterial({
      map: createGlowTexture(),
      color: 0xffb35c,
      transparent: true,
      opacity: 0.32,
      blending: AdditiveBlending,
      depthWrite: false,
    }),
    pools,
    false,
  );
}

function addTrafficSignals(
  scene: SceneTarget,
  map: CityMap,
  random: RandomSource,
  shadows: boolean,
): void {
  const poles: Placement[] = [];
  const lamps: Placement[][] = [[], [], []];
  for (const signal of map.furniture.signals) {
    const placement = { x: signal.x, y: 0, z: signal.z, rotationY: signal.heading };
    poles.push(placement);
    const phase = Math.floor(random() * 3);
    lamps[phase]?.push(placement);
  }
  const pole = bakeProp(function buildSignal(parts) {
    parts.add(new CylinderGeometry(0.2, 0.26, 0.6, 8), 0x3a3f44, [0, 0.3, 0]);
    parts.add(new CylinderGeometry(0.1, 0.12, 6.4, 8), 0x4b5157, [0, 3.5, 0]);
    parts.add(new BoxGeometry(0.42, 1.3, 0.36), 0xc9a227, [0, 4.6, 0.3]);
    parts.add(new BoxGeometry(0.5, 1.38, 0.05), 0x1d1d1f, [0, 4.6, 0.5]);
    for (const y of [5.02, 4.6, 4.18]) {
      parts.add(new BoxGeometry(0.32, 0.07, 0.18), 0x1d1d1f, [0, y + 0.16, 0.58]);
    }
    parts.add(new BoxGeometry(0.4, 0.4, 0.3), 0x1d1d1f, [0, 2.9, 0.24]);
    parts.add(new BoxGeometry(1.4, 0.26, 0.04), 0x1f6b3a, [0.55, 6.55, 0], [0, 0, 0]);
    parts.add(new BoxGeometry(0.04, 0.26, 1.4), 0x1f6b3a, [0, 6.25, 0.55]);
  });
  addInstances(scene, pole, propMaterial, poles, shadows);
  const lampStates = [
    { color: 0xff3b2f, height: 5.02 },
    { color: 0xffb21f, height: 4.6 },
    { color: 0x3dff8b, height: 4.18 },
  ] as const;
  for (const [phase, state] of lampStates.entries()) {
    const lamp = new SphereGeometry(0.13, 10, 8);
    lamp.scale(1, 1, 0.4);
    lamp.translate(0, state.height, 0.53);
    addInstances(
      scene,
      lamp,
      new MeshBasicMaterial({ color: state.color, toneMapped: false }),
      lamps[phase] ?? [],
      false,
    );
  }
  const walk = new BoxGeometry(0.3, 0.3, 0.02);
  walk.translate(0, 2.9, 0.4);
  addInstances(
    scene,
    walk,
    new MeshBasicMaterial({ color: 0xff7a2f, toneMapped: false }),
    poles,
    false,
  );
}

const crownOffsets = [
  [0, 0, 0, 1],
  [0.55, -0.25, 0.3, 0.72],
  [-0.45, -0.15, -0.4, 0.78],
] as const;

function addTrees(scene: SceneTarget, map: CityMap, random: RandomSource, shadows: boolean): void {
  const crowns: Placement[] = [];
  const trunks: Placement[] = [];
  const pits: Placement[] = [];
  for (const tree of map.furniture.trees) {
    const { size } = tree;
    const hue = randomBetween(random, 0.25, 0.36);
    const saturation = randomBetween(random, 0.38, 0.58);
    const lightness = randomBetween(random, 0.26, 0.38);
    const turn = random() * Math.PI * 2;
    for (const [offsetX, offsetY, offsetZ, scale] of crownOffsets) {
      const radius = size * scale;
      crowns.push({
        x: tree.x + (Math.cos(turn) * offsetX - Math.sin(turn) * offsetZ) * size,
        y: size * 1.9 + offsetY * size,
        z: tree.z + (Math.sin(turn) * offsetX + Math.cos(turn) * offsetZ) * size,
        scaleX: radius,
        scaleY: radius * 0.92,
        scaleZ: radius,
        rotationY: random() * 6,
        hsl: [hue, saturation, lightness + (scale - 0.8) * 0.12],
      });
    }
    trunks.push({
      x: tree.x,
      y: 0,
      z: tree.z,
      scaleX: size / 2.4,
      scaleY: size,
      scaleZ: size / 2.4,
    });
    if (!tree.park) pits.push({ x: tree.x, y: 0, z: tree.z, rotationY: turn });
  }
  addInstances(
    scene,
    new IcosahedronGeometry(1, 1),
    new MeshLambertMaterial({ color: 0xffffff, flatShading: true }),
    crowns,
    shadows,
  );
  const trunk = bakeProp(function buildTrunk(parts) {
    parts.add(new CylinderGeometry(0.11, 0.16, 1.5, 7), 0x5b4433, [0, 0.75, 0]);
    parts.addLimb([0, 1.3, 0], [0.32, 1.85, 0.1], 0.06, 0x5b4433);
    parts.addLimb([0, 1.2, 0], [-0.28, 1.75, -0.15], 0.06, 0x5b4433);
  });
  addInstances(scene, trunk, propMaterial, trunks, shadows);
  const pit = bakeProp(function buildPit(parts) {
    parts.add(new BoxGeometry(1.5, 0.06, 1.5), 0x3b2e25, [0, groundLevels.marking + 0.02, 0]);
    for (const side of [-1, 1]) {
      parts.add(new BoxGeometry(1.5, 0.05, 0.05), 0x232628, [0, 0.42, side * 0.75]);
      parts.add(new BoxGeometry(0.05, 0.05, 1.5), 0x232628, [side * 0.75, 0.42, 0]);
      for (const corner of [-1, 1]) {
        parts.add(new BoxGeometry(0.06, 0.45, 0.06), 0x232628, [side * 0.75, 0.22, corner * 0.75]);
      }
    }
  });
  addInstances(scene, pit, propMaterial, pits, false);
}

function addRooftops(
  scene: SceneTarget,
  rooftops: readonly RooftopSpot[],
  random: RandomSource,
  shadows: boolean,
): void {
  const tanks: Placement[] = [];
  const units: Placement[] = [];
  for (const spot of rooftops) {
    const x = spot.x + randomBetween(random, -4, 4);
    const z = spot.z + randomBetween(random, -4, 4);
    if (spot.waterTower) {
      tanks.push({ x, y: spot.height, z, rotationY: random() * 6 });
    } else {
      units.push({
        x,
        y: spot.height + 1.1,
        z,
        rotationY: random() * 3,
        scaleX: randomBetween(random, 2, 5),
        scaleZ: randomBetween(random, 2, 4),
      });
    }
  }
  const tower = bakeProp(function buildTower(parts) {
    for (const [offsetX, offsetZ] of [
      [-1.5, -1.5],
      [1.5, -1.5],
      [-1.5, 1.5],
      [1.5, 1.5],
    ] as const) {
      parts.add(new CylinderGeometry(0.14, 0.14, 4.6, 5), 0x2e2a28, [offsetX, 2.3, offsetZ]);
    }
    parts.add(new CylinderGeometry(2.6, 2.6, 0.2, 14), 0x2e2a28, [0, 4.6, 0]);
    parts.add(new CylinderGeometry(2.25, 2.4, 5.4, 14), 0x8f6243, [0, 7.4, 0]);
    for (const y of [5.4, 7.0, 8.6, 9.8]) {
      parts.add(new TorusGeometry(2.36, 0.05, 4, 20), 0x2e2a28, [0, y, 0], [Math.PI / 2, 0, 0]);
    }
    parts.add(new ConeGeometry(2.55, 1.9, 14), 0x4a3a32, [0, 11.05, 0]);
    parts.add(new SphereGeometry(0.2, 8, 6), 0x2e2a28, [0, 12.05, 0]);
  });
  addInstances(scene, tower, propMaterial, tanks, shadows);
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
  for (const globe of map.furniture.subwayGlobes) posts.push({ x: globe.x, y: 0, z: globe.z });
  const post = bakeProp(function buildPost(parts) {
    parts.add(new CylinderGeometry(0.14, 0.18, 0.5, 8), 0x1d3a2a, [0, 0.25, 0]);
    parts.add(new CylinderGeometry(0.07, 0.09, 2.6, 8), 0x1d3a2a, [0, 1.6, 0]);
    parts.add(new CylinderGeometry(0.16, 0.12, 0.25, 8), 0x1d3a2a, [0, 2.95, 0]);
  });
  addInstances(scene, post, propMaterial, posts, false);
  const globe = new SphereGeometry(0.34, 14, 10);
  globe.translate(0, 3.35, 0);
  addInstances(
    scene,
    globe,
    new MeshBasicMaterial({ color: 0x4dff88, toneMapped: false }),
    posts,
    false,
  );
}

function addHydrants(scene: SceneTarget, map: CityMap, shadows: boolean): void {
  const hydrants = map.furniture.hydrants.map(function place(spot, index): Placement {
    return { x: spot.x, y: 0, z: spot.z, rotationY: index * 1.7 };
  });
  const hydrant = bakeProp(function buildHydrant(parts) {
    parts.add(new CylinderGeometry(0.22, 0.24, 0.1, 10), 0xb51f24, [0, 0.05, 0]);
    parts.add(new CylinderGeometry(0.16, 0.17, 0.55, 10), 0xc8102e, [0, 0.37, 0]);
    parts.add(new CylinderGeometry(0.2, 0.2, 0.07, 10), 0xb51f24, [0, 0.66, 0]);
    parts.add(
      new SphereGeometry(0.15, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2),
      0xd8d8d8,
      [0, 0.68, 0],
    );
    parts.add(new CylinderGeometry(0.03, 0.05, 0.08, 6), 0xd8d8d8, [0, 0.85, 0]);
    for (const side of [-1, 1]) {
      parts.add(
        new CylinderGeometry(0.06, 0.06, 0.14, 8),
        0xd8d8d8,
        [side * 0.22, 0.45, 0],
        [0, 0, Math.PI / 2],
      );
    }
    parts.add(
      new CylinderGeometry(0.08, 0.08, 0.14, 8),
      0xd8d8d8,
      [0, 0.42, 0.21],
      [Math.PI / 2, 0, 0],
    );
  });
  addInstances(scene, hydrant, propMaterial, hydrants, shadows);
}

function addCartsAndBenches(
  scene: SceneTarget,
  map: CityMap,
  random: RandomSource,
  shadows: boolean,
): void {
  const carts: Placement[] = [];
  const umbrellas: Placement[] = [];
  for (const cart of map.furniture.carts) {
    carts.push({ x: cart.x, y: 0, z: cart.z, rotationY: cart.heading });
    umbrellas.push({ x: cart.x, y: 3.1, z: cart.z, hsl: [random(), 0.75, 0.55] });
  }
  const cart = bakeProp(function buildCart(parts) {
    parts.add(new BoxGeometry(1.4, 1.1, 2.3), 0xc9ced6, [0, 0.95, 0]);
    parts.add(new BoxGeometry(1.45, 0.25, 2.35), 0x2b5fa8, [0, 1.25, 0]);
    parts.add(new BoxGeometry(0.9, 0.5, 0.05), 0xfff1c8, [0, 1.05, 1.18]);
    parts.add(new CylinderGeometry(0.05, 0.05, 1.6, 6), 0x8c939b, [0, 2.3, 0]);
    for (const side of [-1, 1]) {
      parts.add(
        new CylinderGeometry(0.28, 0.28, 0.1, 12),
        0x202124,
        [side * 0.75, 0.3, -0.6],
        [0, 0, Math.PI / 2],
      );
    }
    parts.add(new CylinderGeometry(0.05, 0.05, 0.4, 6), 0x8c939b, [0, 0.2, 0.9]);
  });
  addInstances(scene, cart, propMaterial, carts, shadows);
  addInstances(
    scene,
    new ConeGeometry(1.5, 0.7, 12),
    new MeshLambertMaterial({ color: 0xffffff }),
    umbrellas,
    shadows,
  );
  const benches = map.furniture.benches.map(function place(bench): Placement {
    return { x: bench.x, y: 0, z: bench.z, rotationY: bench.heading };
  });
  const bench = bakeProp(function buildBench(parts) {
    for (const slat of [-0.15, 0, 0.15]) {
      parts.add(new BoxGeometry(0.12, 0.04, 1.8), 0x8a5a36, [slat, 0.45, 0]);
    }
    parts.add(new BoxGeometry(0.04, 0.32, 1.8), 0x8a5a36, [-0.26, 0.72, 0], [0, 0, 0.2]);
    for (const end of [-0.8, 0.8]) {
      parts.add(new BoxGeometry(0.5, 0.44, 0.06), 0x1f2326, [-0.02, 0.22, end]);
    }
  });
  addInstances(scene, bench, propMaterial, benches, shadows);
}

const carPaints = [
  [0, 0, 0.08],
  [0, 0, 0.92],
  [0.6, 0.05, 0.62],
  [0.6, 0.04, 0.4],
  [0.62, 0.5, 0.25],
  [0.99, 0.65, 0.38],
  [0.33, 0.25, 0.25],
  [0.08, 0.35, 0.55],
] as const;

function addParkedCars(
  scene: SceneTarget,
  map: CityMap,
  random: RandomSource,
  shadows: boolean,
): void {
  const bodies: Placement[] = [];
  const fittings: Placement[] = [];
  for (const car of map.furniture.parkedCars) {
    const paint = carPaints[Math.floor(random() * carPaints.length)] ?? carPaints[0];
    const length = randomBetween(random, 0.92, 1.08);
    const height = random() < 0.3 ? 1.18 : 1;
    const rotationY = car.heading + (random() < 0.5 ? 0 : Math.PI);
    const placement = { x: car.x, y: 0, z: car.z, rotationY, scaleY: height, scaleZ: length };
    bodies.push({ ...placement, hsl: [paint[0], paint[1], paint[2]] });
    fittings.push(placement);
  }
  const shell = bakeProp(function buildShell(parts) {
    parts.add(new BoxGeometry(1.8, 0.62, 4.4), 0xffffff, [0, 0.62, 0]);
    parts.add(new BoxGeometry(1.7, 0.12, 2.2), 0xffffff, [0, 1.48, -0.25]);
    for (const side of [-1, 1]) {
      parts.add(new BoxGeometry(0.08, 0.5, 0.1), 0xffffff, [side * 0.8, 1.2, 0.82]);
      parts.add(new BoxGeometry(0.08, 0.5, 0.12), 0xffffff, [side * 0.8, 1.2, -1.32]);
    }
  });
  addInstances(scene, shell, propMaterial, bodies, shadows);
  const fitting = bakeProp(function buildFittings(parts) {
    parts.add(new BoxGeometry(1.62, 0.5, 2.15), 0x1c2430, [0, 1.18, -0.25]);
    parts.add(new BoxGeometry(1.86, 0.2, 0.16), 0x9aa0a6, [0, 0.42, 2.22]);
    parts.add(new BoxGeometry(1.86, 0.2, 0.16), 0x9aa0a6, [0, 0.42, -2.22]);
    for (const side of [-1, 1]) {
      parts.add(new BoxGeometry(0.36, 0.14, 0.04), 0xfff3cf, [side * 0.62, 0.74, 2.21]);
      parts.add(new BoxGeometry(0.34, 0.14, 0.04), 0xb3121e, [side * 0.64, 0.76, -2.21]);
      for (const end of [-1.35, 1.35]) {
        parts.add(
          new CylinderGeometry(0.34, 0.34, 0.24, 12),
          0x16171a,
          [side * 0.84, 0.34, end],
          [0, 0, Math.PI / 2],
        );
      }
    }
  });
  addInstances(scene, fitting, propMaterial, fittings, shadows);
}

function addSteamStacks(scene: SceneTarget, map: CityMap): (readonly [number, number])[] {
  const texture = createStripeTexture();
  texture.repeat.set(2, 1.2);
  const stacks = map.furniture.steamStacks.map(function place(stack): Placement {
    return { x: stack.x, y: 1.6, z: stack.z };
  });
  addInstances(
    scene,
    new CylinderGeometry(0.75, 0.9, 3.2, 14, 1, true),
    new MeshLambertMaterial({ map: texture }),
    stacks,
    true,
  );
  return map.furniture.steamStacks.map((stack) => [stack.x, stack.z] as const);
}

export function addStreetProps(
  scene: SceneTarget,
  map: CityMap,
  rooftops: readonly RooftopSpot[],
  shadows: boolean,
): (readonly [number, number])[] {
  const random = createSeededRandom(4242);
  addStreetLights(scene, map, shadows);
  addTrafficSignals(scene, map, random, shadows);
  addTrees(scene, map, random, shadows);
  addRooftops(scene, rooftops, random, shadows);
  addSubwayGlobes(scene, map);
  addHydrants(scene, map, shadows);
  addCartsAndBenches(scene, map, random, shadows);
  addParkedCars(scene, map, random, shadows);
  return addSteamStacks(scene, map);
}
