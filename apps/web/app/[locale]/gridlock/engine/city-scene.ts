import {
  Color,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  RepeatWrapping,
  type Material,
  type Texture,
} from "three";

import type { Collector, SceneTarget } from "./scene-target";

import {
  blockPolygons,
  clipAwayBroadway,
  curbHeight,
  isMidtownCore,
  isTimesSquare,
  listBlocks,
  overlapsReserved,
  sidewalkWidth,
} from "./city-layout";
import {
  billboardCopy,
  createAsphaltTexture,
  createBillboardTexture,
  createFacadeTextures,
  createSidewalkTexture,
  createStorefrontTextures,
  type FacadeStyle,
} from "./city-textures";
import {
  GeometryBuilder,
  insetPolygon,
  polygonArea,
  rectangle,
  type Point2,
} from "./geometry-builder";
import { addLandmarks } from "./landmarks";
import { createSeededRandom, randomBetween, randomItem, type RandomSource } from "./seeded-random";
import { addStreetProps, type RooftopSpot } from "./street-props";
import {
  avenues,
  firstDrivableStreet,
  lastDrivableStreet,
  nearestStreet,
  probeRoads,
  streetHalfWidth,
  streetZ,
} from "./track";

export interface CityOptions {
  readonly shadows: boolean;
}

export interface CityResult {
  readonly animatedTextures: readonly Texture[];
  readonly steamVents: readonly (readonly [number, number])[];
}

const wallPalette = [
  "#e9c9a1",
  "#c97b63",
  "#9fb3c8",
  "#ddd6c8",
  "#b5654a",
  "#8796a6",
  "#e6b85c",
  "#a9b58f",
  "#cdb3db",
  "#f0e0c8",
  "#a06e5c",
  "#7499b5",
].map((value) => new Color(value));

const glassPalette = ["#b8c9dc", "#9fb6cc", "#c6d2dc", "#8fa5b8", "#b4c4c9"].map(
  (value) => new Color(value),
);

const facadeScales: Readonly<Record<FacadeStyle, { horizontal: number; vertical: number }>> = {
  brick: { horizontal: 30, vertical: 26 },
  glass: { horizontal: 26, vertical: 20 },
  stone: { horizontal: 32, vertical: 26 },
};

const storefrontHeight = 5.5;

class BuilderSet {
  private readonly builders = new Map<string, GeometryBuilder>();

  get(kind: string, z: number): GeometryBuilder {
    const key = `${kind}:${Math.floor((z + 1500) / 300)}`;
    let builder = this.builders.get(key);
    if (builder === undefined) {
      builder = new GeometryBuilder();
      this.builders.set(key, builder);
    }
    return builder;
  }

  entries(): IterableIterator<[string, GeometryBuilder]> {
    return this.builders.entries();
  }
}

function centroid(polygon: readonly Point2[]): Point2 {
  let x = 0;
  let z = 0;
  for (const point of polygon) {
    x += point[0] / polygon.length;
    z += point[1] / polygon.length;
  }
  return [x, z];
}

function addGround(scene: SceneTarget): void {
  const asphalt = createAsphaltTexture(11);
  asphalt.repeat.set(4200 / 18, 4200 / 18);
  const ground = new Mesh(
    new PlaneGeometry(4200, 4200, 1, 1),
    new MeshLambertMaterial({ map: asphalt, color: 0xffffff }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);
}

function nearIntersection(z: number): boolean {
  const street = nearestStreet(z);
  return Math.abs(z - streetZ(street)) < streetHalfWidth(street) + 5;
}

function addMarkings(scene: SceneTarget): void {
  const markings = new GeometryBuilder();
  const white = new Color("#f2efe6");
  const yellow = new Color("#ffc400");
  for (const avenue of avenues) {
    if (!avenue.drivable) continue;
    for (let z = streetZ(firstDrivableStreet); z > streetZ(lastDrivableStreet); z -= 9) {
      if (nearIntersection(z) || nearIntersection(z - 4)) continue;
      for (const offset of [-4.4, 4.4]) {
        markings.addFlat(avenue.x + offset, z - 2, 0, 1, 4, 0.32, 0.02, white);
      }
    }
    for (let street = firstDrivableStreet; street <= lastDrivableStreet; street += 1) {
      const halfWidth = streetHalfWidth(street);
      for (const side of [-1, 1]) {
        const crossZ = streetZ(street) + side * (halfWidth + 2.6);
        for (let x = avenue.x - avenue.halfWidth + 1.3; x < avenue.x + avenue.halfWidth; x += 2.3) {
          markings.addFlat(x, crossZ, 0, 1, 3.6, 1.15, 0.02, white);
        }
        const crossX = avenue.x + side * (avenue.halfWidth + 2.6);
        for (let z = streetZ(street) - halfWidth + 1.3; z < streetZ(street) + halfWidth; z += 2.3) {
          markings.addFlat(crossX, z, 1, 0, 3.6, 1.15, 0.02, white);
        }
        markings.addFlat(
          avenue.x,
          streetZ(street) + side * (halfWidth + 5),
          1,
          0,
          0.5,
          avenue.halfWidth * 2 - 1,
          0.02,
          white,
        );
      }
    }
  }
  for (const street of [34, 42, 57, 59]) {
    const breaks = avenues.flatMap((avenue) => [
      avenue.x - avenue.halfWidth - 6,
      avenue.x + avenue.halfWidth + 6,
    ]);
    const stops = [-560, ...breaks, 660];
    for (let index = 0; index < stops.length - 1; index += 2) {
      const start = stops[index] ?? 0;
      const end = stops[index + 1] ?? 0;
      if (end <= start) continue;
      for (const offset of [-0.45, 0.45]) {
        markings.addStrip(
          start,
          streetZ(street) + offset,
          end,
          streetZ(street) + offset,
          0.28,
          0.02,
          yellow,
        );
      }
    }
  }
  const mesh = new Mesh(
    markings.build(),
    new MeshLambertMaterial({
      vertexColors: true,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -4,
    }),
  );
  mesh.receiveShadow = true;
  scene.add(mesh);
}

function chooseStyle(random: RandomSource, height: number): FacadeStyle {
  if (height > 85) return random() < 0.65 ? "glass" : "stone";
  if (height > 40) return random() < 0.5 ? "stone" : random() < 0.5 ? "brick" : "glass";
  return random() < 0.7 ? "brick" : "stone";
}

interface BillboardWall {
  readonly start: Point2;
  readonly end: Point2;
  readonly height: number;
}

interface BuildingContext {
  readonly builders: BuilderSet;
  readonly random: RandomSource;
  readonly rooftops: Collector<RooftopSpot>;
  readonly billboardWalls: Collector<BillboardWall>;
}

function addBuilding(context: BuildingContext, footprint: readonly Point2[]): void {
  const { builders, random } = context;
  const [centerX, centerZ] = centroid(footprint);
  const core = isMidtownCore(centerX, centerZ);
  let height = randomBetween(random, 16, 46);
  if (random() < 0.34) height = randomBetween(random, 48, 105);
  if (random() < (core ? 0.12 : 0.04)) height = randomBetween(random, 110, 190);
  if (!core) height *= 0.72;
  const style = chooseStyle(random, height);
  const color =
    style === "glass" ? randomItem(random, glassPalette) : randomItem(random, wallPalette);
  const scale = facadeScales[style];
  builders.get("storefront", centerZ).addPrism(
    footprint,
    0,
    storefrontHeight,
    color,
    {
      horizontal: 32,
      vertical: storefrontHeight,
    },
    false,
  );
  const area = polygonArea(footprint);
  if (height > 70 && area > 260) {
    const podium = height * randomBetween(random, 0.25, 0.42);
    builders.get(style, centerZ).addPrism(footprint, storefrontHeight, podium, color, scale);
    const tower = insetPolygon(footprint, randomBetween(random, 3, 5.5));
    if (tower.length >= 3 && polygonArea(tower) > 80) {
      builders.get(style, centerZ).addPrism(tower, podium, height, color, scale);
      const crown = insetPolygon(tower, 3);
      if (random() < 0.5 && crown.length >= 3 && polygonArea(crown) > 30) {
        builders
          .get(style, centerZ)
          .addPrism(crown, height, height + randomBetween(random, 6, 18), color, scale);
      }
    } else {
      builders.get(style, centerZ).addPrism(footprint, podium, height, color, scale);
    }
  } else {
    builders.get(style, centerZ).addPrism(footprint, storefrontHeight, height, color, scale);
    const parapet = new Color(color).multiplyScalar(0.7);
    const ring = insetPolygon(footprint, 0.6);
    if (ring.length >= 3 && style !== "glass") {
      builders
        .get("roof", centerZ)
        .addPrism(ring, height, height + 1.1, parapet, { horizontal: 1, vertical: 1 });
    }
    if (height < 75 && area > 140) {
      context.rooftops.push({ x: centerX, z: centerZ, height, waterTower: random() < 0.38 });
    }
  }
  addAwnings(context, footprint, centerZ);
  if (isTimesSquare(centerX, centerZ) && height > 14) {
    for (let index = 0; index < footprint.length; index += 1) {
      const start = footprint[index];
      const end = footprint[(index + 1) % footprint.length];
      if (start === undefined || end === undefined) continue;
      context.billboardWalls.push({ start, end, height });
    }
  }
}

function addAwnings(context: BuildingContext, footprint: readonly Point2[], centerZ: number): void {
  const awningColors = [
    "#c1121f",
    "#1f7a4d",
    "#264c99",
    "#e09f00",
    "#6a2c91",
    "#d9480f",
    "#2b2d42",
  ];
  for (let index = 0; index < footprint.length; index += 1) {
    const start = footprint[index];
    const end = footprint[(index + 1) % footprint.length];
    if (start === undefined || end === undefined) continue;
    const edgeX = end[0] - start[0];
    const edgeZ = end[1] - start[1];
    const length = Math.hypot(edgeX, edgeZ);
    if (length < 8 || context.random() > 0.45) continue;
    const normalX = -edgeZ / length;
    const normalZ = edgeX / length;
    const middleX = (start[0] + end[0]) / 2 + normalX * 6;
    const middleZ = (start[1] + end[1]) / 2 + normalZ * 6;
    if (probeRoads(middleX, middleZ).clearance > 4) continue;
    const width = Math.min(length - 2, randomBetween(context.random, 5, 10));
    const offset = randomBetween(context.random, 1, length - width - 1);
    const directionX = edgeX / length;
    const directionZ = edgeZ / length;
    const awningStartX = start[0] + directionX * offset;
    const awningStartZ = start[1] + directionZ * offset;
    const awning: Point2[] = [
      [awningStartX, awningStartZ],
      [awningStartX + directionX * width, awningStartZ + directionZ * width],
      [
        awningStartX + directionX * width + normalX * 1.8,
        awningStartZ + directionZ * width + normalZ * 1.8,
      ],
      [awningStartX + normalX * 1.8, awningStartZ + normalZ * 1.8],
    ];
    context.builders
      .get("roof", centerZ)
      .addPrism(awning, 4.3, 4.8, new Color(randomItem(context.random, awningColors)), {
        horizontal: 1,
        vertical: 1,
      });
  }
}

function addBlocks(scene: SceneTarget, context: BuildingContext): void {
  const slabs = new GeometryBuilder();
  const curb = new GeometryBuilder();
  const concrete = new Color("#ffffff");
  const curbColor = new Color("#9d978e");
  for (const block of listBlocks()) {
    for (const polygon of blockPolygons(block, 0)) {
      slabs.addCap(polygon, curbHeight, concrete, 6);
      curb.addPrism(polygon, 0, curbHeight, curbColor, { horizontal: 1, vertical: 1 }, false);
    }
    const width = block.maximumX - block.minimumX - sidewalkWidth * 2;
    let x = block.minimumX + sidewalkWidth;
    const depthSplit = context.random() < 0.5;
    while (x < block.minimumX + sidewalkWidth + width - 1) {
      let lotWidth = randomBetween(context.random, 14, 34);
      const remaining = block.minimumX + sidewalkWidth + width - x;
      if (remaining - lotWidth < 14) lotWidth = remaining;
      const zMin = block.minimumZ + sidewalkWidth;
      const zMax = block.maximumZ - sidewalkWidth;
      const rows: readonly (readonly [number, number])[] = depthSplit
        ? [
            [zMin, (zMin + zMax) / 2],
            [(zMin + zMax) / 2, zMax],
          ]
        : [[zMin, zMax]];
      for (const [rowMin, rowMax] of rows) {
        const gap = randomBetween(context.random, 0.2, 1);
        const lot = rectangle(x + gap, x + lotWidth - gap, rowMin + gap, rowMax - gap);
        if (overlapsReserved(lot)) continue;
        for (const piece of clipAwayBroadway(lot, sidewalkWidth)) {
          if (polygonArea(piece) > 50) addBuilding(context, piece);
        }
      }
      x += lotWidth;
    }
  }
  const sidewalkTexture = createSidewalkTexture();
  sidewalkTexture.wrapS = RepeatWrapping;
  sidewalkTexture.wrapT = RepeatWrapping;
  const slabMesh = new Mesh(slabs.build(), new MeshLambertMaterial({ map: sidewalkTexture }));
  slabMesh.receiveShadow = true;
  const curbMesh = new Mesh(curb.build(), new MeshLambertMaterial({ vertexColors: true }));
  curbMesh.receiveShadow = true;
  scene.add(slabMesh, curbMesh);
}

function addBuildingMeshes(scene: SceneTarget, builders: BuilderSet, options: CityOptions): void {
  const materials = new Map<string, Material>();
  for (const style of ["brick", "glass", "stone"] as const) {
    const textures = createFacadeTextures(style, style.length * 97);
    materials.set(
      style,
      new MeshLambertMaterial({
        map: textures.map,
        emissiveMap: textures.emissiveMap,
        emissive: 0xffffff,
        emissiveIntensity: 1.15,
        vertexColors: true,
      }),
    );
  }
  const storefront = createStorefrontTextures(5);
  materials.set(
    "storefront",
    new MeshLambertMaterial({
      map: storefront.map,
      emissiveMap: storefront.emissiveMap,
      emissive: 0xffffff,
      emissiveIntensity: 1.3,
    }),
  );
  materials.set("roof", new MeshLambertMaterial({ vertexColors: true }));
  for (const [key, builder] of builders.entries()) {
    if (builder.isEmpty) continue;
    const material = materials.get(key.split(":")[0] ?? "");
    if (material === undefined) continue;
    const mesh = new Mesh(builder.build(), material);
    mesh.castShadow = options.shadows;
    mesh.receiveShadow = options.shadows;
    scene.add(mesh);
  }
}

function addBillboards(
  scene: SceneTarget,
  walls: readonly BillboardWall[],
  random: RandomSource,
): Texture[] {
  const materials = billboardCopy.map(function createMaterial(copy, index) {
    return new MeshBasicMaterial({
      map: createBillboardTexture(copy, index * 31 + 7),
      side: DoubleSide,
      toneMapped: false,
    });
  });
  const animated: Texture[] = [];
  for (let index = 0; index < materials.length; index += 4) {
    const map = materials[index]?.map;
    if (map !== undefined && map !== null) animated.push(map);
  }
  for (const wall of walls) {
    const edgeX = wall.end[0] - wall.start[0];
    const edgeZ = wall.end[1] - wall.start[1];
    const length = Math.hypot(edgeX, edgeZ);
    if (length < 8) continue;
    const normalX = -edgeZ / length;
    const normalZ = edgeX / length;
    const middleX = (wall.start[0] + wall.end[0]) / 2;
    const middleZ = (wall.start[1] + wall.end[1]) / 2;
    if (probeRoads(middleX + normalX * 8, middleZ + normalZ * 8).clearance > 3) continue;
    let y = randomBetween(random, 6.5, 9);
    const levels = wall.height > 50 ? 3 : wall.height > 28 ? 2 : 1;
    for (let level = 0; level < levels; level += 1) {
      const width = Math.min(length * randomBetween(random, 0.6, 0.92), 40);
      const height = Math.min(width * 0.5, randomBetween(random, 7, 17));
      if (y + height > wall.height - 2) break;
      const panel = new Mesh(new PlaneGeometry(width, height), randomItem(random, materials));
      panel.position.set(middleX + normalX * 0.4, y + height / 2, middleZ + normalZ * 0.4);
      panel.rotation.y = Math.atan2(normalX, normalZ);
      scene.add(panel);
      y += height + randomBetween(random, 2, 6);
    }
  }
  return animated;
}

export function buildCity(scene: SceneTarget, options: CityOptions): CityResult {
  const random = createSeededRandom(20_261_219);
  addGround(scene);
  addMarkings(scene);
  const builders = new BuilderSet();
  const rooftops: RooftopSpot[] = [];
  const billboardWalls: BillboardWall[] = [];
  const context: BuildingContext = { builders, random, rooftops, billboardWalls };
  addBlocks(scene, context);
  addLandmarks(scene, function addLandmarkPrism(style, footprint, bottom, top, color) {
    builders
      .get(style, centroid(footprint)[1])
      .addPrism(footprint, bottom, top, new Color(color), facadeScales[style]);
  });
  addBuildingMeshes(scene, builders, options);
  const animatedTextures = addBillboards(scene, billboardWalls, random);
  const steamVents = addStreetProps(scene, rooftops, options.shadows);
  return { animatedTextures, steamVents };
}
