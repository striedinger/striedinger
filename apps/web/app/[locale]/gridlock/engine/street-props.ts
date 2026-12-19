import {
  AdditiveBlending,
  BoxGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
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

import type { ReadonlyValue } from "../../../../lib/values";
import type { SceneTarget } from "./scene-target";

import {
  createBannerTexture,
  createCheckerTexture,
  createChevronTexture,
  createGlowTexture,
  createStripeTexture,
} from "./city-textures";
import { GeometryBuilder } from "./geometry-builder";
import { createSeededRandom, randomBetween, type RandomSource } from "./seeded-random";
import {
  avenues,
  eastDrivableAvenueX,
  firstDrivableStreet,
  lastDrivableStreet,
  parkSouthZ,
  ramps,
  routeSegments,
  startLineZ,
  streetHalfWidth,
  streetZ,
  westDrivableAvenueX,
} from "./track";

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

function addInstances<Geometry extends BufferGeometry, Surface extends Material>(
  scene: SceneTarget,
  geometry: ReadonlyValue<Geometry>,
  material: ReadonlyValue<Surface>,
  placements: readonly Placement[],
  shadows: boolean,
): void {
  if (placements.length === 0) return;
  const mesh = new InstancedMesh(geometry, material, placements.length);
  const dummy = new Object3D();
  const tint = new Color();
  placements.forEach(function writeInstance(placement, index) {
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

function addStreetLights(scene: SceneTarget, shadows: boolean): void {
  const poles: Placement[] = [];
  const heads: Placement[] = [];
  const pools: Placement[] = [];
  function light(x: number, z: number, armX: number, armZ: number): void {
    const rotationY = Math.atan2(armX, armZ);
    poles.push(
      { x, y: 4.5, z },
      {
        x: x + armX * 1.6,
        y: 8.8,
        z: z + armZ * 1.6,
        rotationY,
        scaleX: 0.6,
        scaleY: 0.35,
        scaleZ: 6,
      },
    );
    heads.push({ x: x + armX * 3.2, y: 8.55, z: z + armZ * 3.2, rotationY });
    pools.push({
      x: x + armX * 3.6,
      y: 0.06,
      z: z + armZ * 3.6,
      scaleX: 15,
      scaleY: 15,
      scaleZ: 1,
    });
  }
  for (const avenue of avenues) {
    if (!avenue.drivable) continue;
    for (let street = firstDrivableStreet; street < lastDrivableStreet; street += 1) {
      const z = streetZ(street) - 25;
      light(avenue.x - avenue.halfWidth - 1.1, z, 1, 0);
      light(avenue.x + avenue.halfWidth + 1.1, z + 12, -1, 0);
    }
  }
  for (const street of [34, 42, 57]) {
    for (let x = westDrivableAvenueX + 55; x < eastDrivableAvenueX; x += 110) {
      light(x, streetZ(street) - streetHalfWidth(street) - 1.1, 0, 1);
      light(x + 20, streetZ(street) + streetHalfWidth(street) + 1.1, 0, -1);
    }
  }
  const steel = new MeshLambertMaterial({ color: 0x3c4148 });
  addInstances(scene, new CylinderGeometry(0.16, 0.22, 9, 6), steel, poles, shadows);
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

function addTrafficSignals(scene: SceneTarget, random: RandomSource, shadows: boolean): void {
  const poles: Placement[] = [];
  const housings: Placement[] = [];
  const red: Placement[] = [];
  const green: Placement[] = [];
  for (const avenue of avenues) {
    if (!avenue.drivable) continue;
    for (let street = firstDrivableStreet; street <= lastDrivableStreet; street += 1) {
      if (random() < 0.4) continue;
      const x = avenue.x + avenue.halfWidth + 1.2;
      const z = streetZ(street) + streetHalfWidth(street) + 1.2;
      poles.push({ x, y: 3.5, z });
      housings.push({ x, y: 6.6, z });
      const lamp = random() < 0.5 ? red : green;
      lamp.push({ x: x - 0.55, y: random() < 0.5 ? 7.3 : 6.1, z }, { x, y: 6.7, z: z - 0.55 });
    }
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

function addTrees(scene: SceneTarget, random: RandomSource, shadows: boolean): void {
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
  for (let index = 0; index < 420; index += 1) {
    tree(
      randomBetween(random, -94, 204),
      randomBetween(random, parkSouthZ - 500, parkSouthZ - 8),
      randomBetween(random, 3, 5.6),
    );
  }
  for (let index = 0; index < 26; index += 1) {
    tree(
      randomBetween(random, 128, 168),
      randomBetween(random, 16, 86),
      randomBetween(random, 2.6, 3.6),
    );
  }
  for (let street = 28; street < 66; street += 1) {
    tree(330, streetZ(street) - 25, 2.4);
  }
  for (let street = firstDrivableStreet; street < lastDrivableStreet; street += 1) {
    for (const x of [-60, 55, 165]) {
      if (random() < 0.55) continue;
      const side = random() < 0.5 ? -1 : 1;
      tree(
        x + randomBetween(random, -18, 18),
        streetZ(street) + side * (streetHalfWidth(street) + 1.6),
        randomBetween(random, 1.8, 2.5),
      );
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

function addSubwayGlobes(scene: SceneTarget): void {
  const corners: readonly (readonly [number, number])[] = [
    [0, 42],
    [110, 42],
    [220, 42],
    [110, 34],
    [0, 50],
    [110, 47],
    [220, 53],
    [-110, 42],
    [0, 57],
    [110, 57],
    [220, 47],
    [0, 34],
  ];
  const posts: Placement[] = [];
  const globes: Placement[] = [];
  for (const [x, street] of corners) {
    const postX = x - 15.5;
    const postZ = streetZ(street) + streetHalfWidth(street) + 2;
    posts.push({ x: postX, y: 1.6, z: postZ });
    globes.push({ x: postX, y: 3.4, z: postZ });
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

function addHydrantsAndCarts(scene: SceneTarget, random: RandomSource, shadows: boolean): void {
  const hydrants: Placement[] = [];
  const carts: Placement[] = [];
  const umbrellas: Placement[] = [];
  for (const avenue of avenues) {
    if (!avenue.drivable) continue;
    for (let street = firstDrivableStreet; street <= lastDrivableStreet; street += 2) {
      const side = random() < 0.5 ? -1 : 1;
      const x = avenue.x + side * (avenue.halfWidth + 0.9);
      const z = streetZ(street) - streetHalfWidth(street) - randomBetween(random, 3, 10);
      hydrants.push({ x, y: 0.75, z });
      if (random() < 0.18) {
        const cartX = avenue.x + side * (avenue.halfWidth + 1.8);
        const cartZ = z - 12;
        carts.push({ x: cartX, y: 1.1, z: cartZ });
        umbrellas.push({
          x: cartX,
          y: 3.4,
          z: cartZ,
          hsl: [random(), 0.8, 0.55],
        });
      }
    }
  }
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

function addSteamStacks(scene: SceneTarget): (readonly [number, number])[] {
  const vents: (readonly [number, number])[] = [
    [4, streetZ(51) + 6],
    [-4, streetZ(54) - 8],
    [216, streetZ(48)],
    [224, streetZ(39) + 5],
    [150, streetZ(57) - 3],
    [60, streetZ(41) - 10],
    [222, streetZ(53)],
  ];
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

function addBarricades(scene: SceneTarget): void {
  const builder = new GeometryBuilder();
  const stripeColor = new Color(0xffffff);
  function barricade(x: number, z: number, alongX: boolean, length: number): void {
    const halfLength = length / 2;
    const minimumX = alongX ? x - halfLength : x - 0.25;
    const maximumX = alongX ? x + halfLength : x + 0.25;
    const minimumZ = alongX ? z - 0.25 : z - halfLength;
    const maximumZ = alongX ? z + 0.25 : z + halfLength;
    builder.addBox(minimumX, maximumX, minimumZ, maximumZ, 0.9, 1.8, stripeColor, {
      horizontal: 6,
      vertical: 0.9,
    });
    for (let offset = -halfLength + 1; offset <= halfLength - 1; offset += 4) {
      const legX = alongX ? x + offset : x;
      const legZ = alongX ? z : z + offset;
      builder.addBox(
        legX - 0.12,
        legX + 0.12,
        legZ - 0.12,
        legZ + 0.12,
        0,
        0.9,
        new Color(0x333333),
        { horizontal: 100, vertical: 100 },
      );
    }
  }
  for (const avenue of avenues) {
    if (!avenue.drivable) continue;
    barricade(
      avenue.x,
      streetZ(firstDrivableStreet) + streetHalfWidth(firstDrivableStreet) + 1,
      true,
      avenue.halfWidth * 2,
    );
    if (avenue.reachesPark) {
      barricade(avenue.x, parkSouthZ - 1, true, avenue.halfWidth * 2);
    }
  }
  for (let street = firstDrivableStreet; street <= lastDrivableStreet; street += 1) {
    barricade(westDrivableAvenueX - 14, streetZ(street), false, streetHalfWidth(street) * 2);
    barricade(eastDrivableAvenueX + 14, streetZ(street), false, streetHalfWidth(street) * 2);
  }
  const mesh = new Mesh(
    builder.build(),
    new MeshLambertMaterial({ map: createStripeTexture(), vertexColors: true }),
  );
  mesh.castShadow = true;
  scene.add(mesh);
}

function addStartGantry(scene: SceneTarget): void {
  const checker = new Mesh(
    new PlaneGeometry(26, 3.2),
    new MeshBasicMaterial({
      map: createCheckerTexture(),
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -6,
    }),
  );
  checker.rotation.x = -Math.PI / 2;
  checker.position.set(0, 0.03, startLineZ);
  const dark = new MeshLambertMaterial({ color: 0x222222 });
  const bannerMaterial = new MeshBasicMaterial({
    map: createBannerTexture("GRIDLOCK GRAND PRIX"),
    toneMapped: false,
  });
  const banner = new Mesh(new BoxGeometry(28, 4.5, 0.6), [
    dark,
    dark,
    dark,
    dark,
    bannerMaterial,
    bannerMaterial,
  ]);
  banner.position.set(0, 11, startLineZ);
  banner.castShadow = true;
  scene.add(checker);
  scene.add(banner);
  for (const x of [-14, 14]) {
    const pole = new Mesh(new BoxGeometry(0.8, 13, 0.8), dark);
    pole.position.set(x, 6.5, startLineZ);
    pole.castShadow = true;
    scene.add(pole);
  }
}

function addTurnSigns(scene: SceneTarget): void {
  const material = new MeshBasicMaterial({
    map: createChevronTexture("#ffcc00", "#111111"),
    side: DoubleSide,
    toneMapped: false,
  });
  const post = new MeshLambertMaterial({ color: 0x333333 });
  for (let index = 1; index < routeSegments.length; index += 1) {
    const incoming = routeSegments[index - 1];
    const outgoing = routeSegments[index];
    if (incoming === undefined || outgoing === undefined) continue;
    const turn =
      incoming.directionX * outgoing.directionZ - incoming.directionZ * outgoing.directionX;
    if (Math.abs(turn) < 0.3) continue;
    const reach = outgoing.halfWidth + 5;
    const x = outgoing.startX + incoming.directionX * reach - outgoing.directionX * 8;
    const z = outgoing.startZ + incoming.directionZ * reach - outgoing.directionZ * 8;
    const sign = new Mesh(new PlaneGeometry(10, 5), material);
    sign.position.set(x, 6, z);
    sign.rotation.y = Math.atan2(-incoming.directionX, -incoming.directionZ);
    if (turn < 0) sign.scale.x = -1;
    const pole = new Mesh(new BoxGeometry(0.4, 4, 0.4), post);
    pole.position.set(x, 2, z);
    scene.add(sign);
    scene.add(pole);
  }
}

function addRampMeshes(scene: SceneTarget): void {
  const builder = new GeometryBuilder();
  const color = new Color(0xffffff);
  for (const ramp of ramps) {
    const rightX = -ramp.directionZ;
    const rightZ = ramp.directionX;
    const point = (
      along: number,
      across: number,
      height: number,
    ): readonly [number, number, number] => [
      ramp.x + ramp.directionX * along + rightX * across,
      height,
      ramp.z + ramp.directionZ * along + rightZ * across,
    ];
    const w = ramp.halfWidth;
    const l = ramp.length;
    const h = ramp.height;
    builder.addQuad(
      [point(0, w, 0.02), point(0, -w, 0.02), point(l, -w, h), point(l, w, h)],
      [0, 1, 0],
      [
        [0, 0],
        [1, 0],
        [1, 1.6],
        [0, 1.6],
      ],
      color,
    );
    builder.addQuad(
      [point(l, w, 0), point(l, -w, 0), point(l, -w, h), point(l, w, h)],
      [ramp.directionX, 0, ramp.directionZ],
      [
        [0, 0],
        [1, 0],
        [1, 0.3],
        [0, 0.3],
      ],
      color,
    );
    builder.addQuad(
      [point(0, w, 0), point(l, w, 0), point(l, w, h), point(0, w, 0)],
      [rightX, 0, rightZ],
      [
        [0, 0],
        [1, 0],
        [1, 0.3],
        [0, 0],
      ],
      color,
    );
    builder.addQuad(
      [point(l, -w, 0), point(0, -w, 0), point(0, -w, 0), point(l, -w, h)],
      [-rightX, 0, -rightZ],
      [
        [0, 0],
        [1, 0],
        [1, 0],
        [0, 0.3],
      ],
      color,
    );
  }
  const texture = createChevronTexture("#111111", "#ffcc00");
  const mesh = new Mesh(
    builder.build(),
    new MeshLambertMaterial({ map: texture, side: DoubleSide }),
  );
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);
}

export function addStreetProps(
  scene: SceneTarget,
  rooftops: readonly RooftopSpot[],
  shadows: boolean,
): (readonly [number, number])[] {
  const random = createSeededRandom(4242);
  addStreetLights(scene, shadows);
  addTrafficSignals(scene, random, shadows);
  addTrees(scene, random, shadows);
  addRooftops(scene, rooftops, random, shadows);
  addSubwayGlobes(scene);
  addHydrantsAndCarts(scene, random, shadows);
  addBarricades(scene);
  addStartGantry(scene);
  addTurnSigns(scene);
  addRampMeshes(scene);
  return addSteamStacks(scene);
}
