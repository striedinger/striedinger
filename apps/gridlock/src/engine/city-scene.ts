import {
  Color,
  DoubleSide,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  type Material,
  type Texture,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

import type { ReadonlyValue } from "../lib/values";
import type { CityMap } from "../map/city-map";
import type { MapBuilding } from "../map/map-format";
import type { Collector, SceneTarget } from "./scene-target";

import { addCityGround, toPoints } from "./city-ground";
import {
  billboardCopy,
  createBillboardTexture,
  createFacadeTextures,
  createStorefrontTextures,
  type FacadeStyle,
} from "./city-textures";
import { DetailLayer } from "./detail-layer";
import { GeometryBuilder, polygonArea, type Point2 } from "./geometry-builder";
import { addLandmarkSpires } from "./landmarks";
import { createSeededRandom, randomBetween, randomItem, type RandomSource } from "./seeded-random";
import { addStreetProps, type RooftopSpot } from "./street-props";

export interface CityOptions {
  readonly shadows: boolean;
}

export interface CityResult {
  readonly animatedTextures: readonly Texture[];
  readonly steamVents: readonly (readonly [number, number])[];
  readonly details: DetailLayer;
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
  brick: { horizontal: 16, vertical: 14 },
  glass: { horizontal: 15, vertical: 14 },
  stone: { horizontal: 18, vertical: 15 },
};

const storefrontHeight = 5.5;
const floorHeight = 3.5;
const ironColor = new Color("#2b2a30");
const shedColor = new Color("#2f5d3a");
const trimColor = new Color("#efe4d0");
const flatUv = { horizontal: 1, vertical: 1 };
const chunkSize = 450;
const timesSquare: Point2 = [-580, -298];
const maximumFireEscapes = 1100;
const maximumRooftops = 2600;

class BuilderSet {
  private readonly builders = new Map<string, GeometryBuilder>();

  get(kind: string, x: number, z: number): GeometryBuilder {
    const key = `${kind}:${String(Math.floor(x / chunkSize))}:${String(Math.floor(z / chunkSize))}`;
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

interface BillboardWall {
  readonly start: Point2;
  readonly end: Point2;
  readonly height: number;
}

interface BuildingContext {
  readonly map: CityMap;
  readonly builders: BuilderSet;
  readonly random: RandomSource;
  readonly rooftops: Collector<RooftopSpot>;
  readonly billboardWalls: Collector<BillboardWall>;
  readonly budget: { fireEscapes: number; rooftops: number };
}

function buildingColor(building: MapBuilding, random: RandomSource): Color {
  if (building.color !== null) return new Color(building.color);
  return building.style === "glass"
    ? randomItem(random, glassPalette)
    : randomItem(random, wallPalette);
}

function addBuilding<Context extends BuildingContext>(
  context: ReadonlyValue<Context>,
  building: MapBuilding,
): void {
  const { builders, random } = context;
  const footprint = toPoints(building.outline);
  if (footprint.length < 3) return;
  const [centerX, centerZ] = centroid(footprint);
  const { base, height, style } = building;
  const color = buildingColor(building, random);
  const scale = facadeScales[style];
  const facade = builders.get(style, centerX, centerZ);
  const grounded = base < 0.5;
  const withStorefront = grounded && height > 9;
  const facadeBottom = withStorefront ? storefrontHeight : base;
  if (withStorefront) {
    builders
      .get("storefront", centerX, centerZ)
      .addPrism(
        footprint,
        0,
        storefrontHeight,
        color,
        { horizontal: 32, vertical: storefrontHeight },
        false,
      );
  }
  const lowRise = style !== "glass" && height < 80;
  facade.addPrism(footprint, facadeBottom, height + (lowRise ? 1 : 0), color, scale, false);
  facade.addCap(footprint, height, color, null);
  if (lowRise && footprint.length === 4 && grounded) {
    const trim = builders.get("roof", centerX, centerZ);
    const cornice = random() < 0.5 ? trimColor : new Color(color).multiplyScalar(0.7);
    trim.addPrism(outsetRectangle(footprint, 0.6), height - 1.4, height - 0.4, cornice, flatUv);
    if (withStorefront) {
      trim.addPrism(
        outsetRectangle(footprint, 0.3),
        storefrontHeight,
        storefrontHeight + 0.5,
        trimColor,
        flatUv,
      );
    }
  }
  const area = polygonArea(footprint);
  if (lowRise && height > 12 && area > 150 && context.budget.rooftops < maximumRooftops) {
    context.budget.rooftops += 1;
    context.rooftops.push({
      x: centerX,
      z: centerZ,
      height,
      waterTower: style === "brick" ? random() < 0.45 : random() < 0.15,
    });
  }
  if (!grounded) return;
  addFacadeDetails(
    context,
    footprint,
    centerX,
    centerZ,
    style === "brick" && height < 45 ? height : 0,
  );
  if (height > 14 && Math.hypot(centerX - timesSquare[0], centerZ - timesSquare[1]) < 170) {
    for (const [index, start] of footprint.entries()) {
      const end = footprint[(index + 1) % footprint.length];
      if (end !== undefined) context.billboardWalls.push({ start, end, height });
    }
  }
}

function outsetRectangle(footprint: readonly Point2[], amount: number): Point2[] {
  const [centerX, centerZ] = centroid(footprint);
  return footprint.map(function outset([x, z]): Point2 {
    return [x + Math.sign(x - centerX) * amount, z + Math.sign(z - centerZ) * amount];
  });
}

interface FacadeEdge {
  readonly startX: number;
  readonly startZ: number;
  readonly directionX: number;
  readonly directionZ: number;
  readonly normalX: number;
  readonly normalZ: number;
  readonly length: number;
}

function edgeQuad(edge: FacadeEdge, from: number, to: number, near: number, far: number): Point2[] {
  function at(along: number, out: number): Point2 {
    return [
      edge.startX + edge.directionX * along + edge.normalX * out,
      edge.startZ + edge.directionZ * along + edge.normalZ * out,
    ];
  }
  return [at(from, near), at(to, near), at(to, far), at(from, far)];
}

const awningColors = [
  "#c1121f",
  "#1f7a4d",
  "#264c99",
  "#e09f00",
  "#6a2c91",
  "#d9480f",
  "#2b2d42",
].map((value) => new Color(value));

function addAwning<Context extends BuildingContext>(
  context: ReadonlyValue<Context>,
  edge: FacadeEdge,
  centerX: number,
  centerZ: number,
): void {
  const width = Math.min(edge.length - 2, randomBetween(context.random, 5, 10));
  const offset = randomBetween(context.random, 1, edge.length - width - 1);
  context.builders
    .get("roof", centerX, centerZ)
    .addPrism(
      edgeQuad(edge, offset, offset + width, 0, 1.8),
      4.3,
      4.8,
      randomItem(context.random, awningColors),
      flatUv,
    );
}

function addSidewalkShed<Context extends BuildingContext>(
  context: ReadonlyValue<Context>,
  edge: FacadeEdge,
  centerX: number,
  centerZ: number,
): void {
  const builder = context.builders.get("roof", centerX, centerZ);
  const depth = 2.8;
  builder.addPrism(edgeQuad(edge, 0.5, edge.length - 0.5, 0, depth), 3.6, 4.1, shedColor, flatUv);
  for (let along = 0.7; along < edge.length - 0.5; along += 3) {
    builder.addPrism(
      edgeQuad(edge, along, along + 0.16, depth - 0.2, depth - 0.04),
      0,
      3.6,
      shedColor,
      flatUv,
    );
  }
}

function addFireEscape<Context extends BuildingContext>(
  context: ReadonlyValue<Context>,
  edge: FacadeEdge,
  centerX: number,
  centerZ: number,
  height: number,
): void {
  const builder = context.builders.get("roof", centerX, centerZ);
  const width = Math.min(edge.length - 3, randomBetween(context.random, 5, 7.5));
  const from = randomBetween(context.random, 1.5, edge.length - width - 1.5);
  const to = from + width;
  let floor = 0;
  for (let y = storefrontHeight + 2.6; y < height - 2.5; y += floorHeight) {
    builder.addPrism(edgeQuad(edge, from, to, 0, 1.3), y, y + 0.14, ironColor, flatUv);
    builder.addPrism(edgeQuad(edge, from, to, 1.22, 1.3), y + 0.95, y + 1.05, ironColor, flatUv);
    if (y + floorHeight < height - 2.5) {
      const rising = floor % 2 === 0;
      const low = rising ? from + 0.6 : to - 2.2;
      builder.addPrism(
        edgeQuad(edge, low, low + 1.6, 0.3, 0.95),
        y + 0.14,
        y + floorHeight,
        ironColor,
        flatUv,
      );
    }
    floor += 1;
  }
}

function addFacadeDetails<Context extends BuildingContext>(
  context: ReadonlyValue<Context>,
  footprint: readonly Point2[],
  centerX: number,
  centerZ: number,
  fireEscapeHeight: number,
): void {
  for (const [index, start] of footprint.entries()) {
    const end = footprint[(index + 1) % footprint.length];
    if (end === undefined) continue;
    const edgeX = end[0] - start[0];
    const edgeZ = end[1] - start[1];
    const length = Math.hypot(edgeX, edgeZ);
    if (length < 8) continue;
    const edge: FacadeEdge = {
      startX: start[0],
      startZ: start[1],
      directionX: edgeX / length,
      directionZ: edgeZ / length,
      normalX: -edgeZ / length,
      normalZ: edgeX / length,
      length,
    };
    const middleX = (start[0] + end[0]) / 2;
    const middleZ = (start[1] + end[1]) / 2;
    const facesRoad = [5, 9].some(function onRoad(distance) {
      return (
        context.map.surfaceAt(
          middleX + edge.normalX * distance,
          middleZ + edge.normalZ * distance,
        ) === "road"
      );
    });
    if (!facesRoad) continue;
    const roll = context.random();
    if (roll < 0.06) addSidewalkShed(context, edge, centerX, centerZ);
    else if (roll < 0.42) addAwning(context, edge, centerX, centerZ);
    if (
      fireEscapeHeight > 14 &&
      length > 10 &&
      context.budget.fireEscapes < maximumFireEscapes &&
      context.random() < 0.4
    ) {
      context.budget.fireEscapes += 1;
      addFireEscape(context, edge, centerX, centerZ, fireEscapeHeight);
    }
  }
}

function addBuildingMeshes(
  scene: SceneTarget,
  details: SceneTarget,
  builders: BuilderSet,
  options: CityOptions,
): void {
  const materials = new Map<string, Material>();
  for (const style of ["brick", "glass", "stone"] as const) {
    const textures = createFacadeTextures(style, style.length * 97);
    materials.set(
      style,
      new MeshLambertMaterial({
        map: textures.map,
        emissiveMap: textures.emissiveMap,
        emissive: 0xffffff,
        emissiveIntensity: style === "glass" ? 0.45 : 0.8,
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
      emissiveIntensity: 0.5,
    }),
  );
  materials.set("roof", new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }));
  for (const [key, builder] of builders.entries()) {
    if (builder.isEmpty) continue;
    const material = materials.get(key.split(":")[0] ?? "");
    if (material === undefined) continue;
    const mesh = new Mesh(builder.build(), material);
    mesh.castShadow = options.shadows;
    mesh.receiveShadow = options.shadows;
    if (key.startsWith("roof")) details.add(mesh);
    else scene.add(mesh);
  }
}

function addBillboards(
  scene: SceneTarget,
  map: CityMap,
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
    const texture = materials[index]?.map;
    if (texture !== undefined && texture !== null) animated.push(texture);
  }
  const panels = materials.map((): PlaneGeometry[] => []);
  for (const wall of walls) {
    const edgeX = wall.end[0] - wall.start[0];
    const edgeZ = wall.end[1] - wall.start[1];
    const length = Math.hypot(edgeX, edgeZ);
    if (length < 8) continue;
    const normalX = -edgeZ / length;
    const normalZ = edgeX / length;
    const middleX = (wall.start[0] + wall.end[0]) / 2;
    const middleZ = (wall.start[1] + wall.end[1]) / 2;
    if (map.surfaceAt(middleX + normalX * 8, middleZ + normalZ * 8) !== "road") continue;
    let y = randomBetween(random, 6.5, 9);
    const levels = wall.height > 50 ? 3 : wall.height > 28 ? 2 : 1;
    for (let level = 0; level < levels; level += 1) {
      const width = Math.min(length * randomBetween(random, 0.6, 0.92), 40);
      const height = Math.min(width * 0.5, randomBetween(random, 7, 17));
      if (y + height > wall.height - 2) break;
      const panel = new PlaneGeometry(width, height);
      panel.rotateY(Math.atan2(normalX, normalZ));
      panel.translate(middleX + normalX * 0.4, y + height / 2, middleZ + normalZ * 0.4);
      panels[Math.floor(random() * panels.length)]?.push(panel);
      y += height + randomBetween(random, 2, 6);
    }
  }
  for (const [index, geometries] of panels.entries()) {
    const material = materials[index];
    if (geometries.length === 0 || material === undefined) continue;
    scene.add(new Mesh(mergeGeometries(geometries), material));
  }
  return animated;
}

export function buildCity(scene: SceneTarget, map: CityMap, options: CityOptions): CityResult {
  const random = createSeededRandom(20_261_219);
  addCityGround(scene, map);
  const builders = new BuilderSet();
  const rooftops: RooftopSpot[] = [];
  const billboardWalls: BillboardWall[] = [];
  const context: BuildingContext = {
    map,
    builders,
    random,
    rooftops,
    billboardWalls,
    budget: { fireEscapes: 0, rooftops: 0 },
  };
  for (const building of map.data.buildings) {
    if (building.visible) addBuilding(context, building);
  }
  const details = new DetailLayer(scene);
  addBuildingMeshes(scene, details, builders, options);
  addLandmarkSpires(scene, map);
  const animatedTextures = addBillboards(scene, map, billboardWalls, random);
  const steamVents = addStreetProps(details, map, rooftops, options.shadows);
  return { animatedTextures, steamVents, details };
}
