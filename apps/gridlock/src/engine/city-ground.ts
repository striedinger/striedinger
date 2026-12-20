import {
  Color,
  InstancedMesh,
  Mesh,
  MeshLambertMaterial,
  Object3D,
  PlaneGeometry,
  RepeatWrapping,
  BoxGeometry,
} from "three";

import type { ReadonlyValue } from "../lib/values";
import type { CityMap, RoadEdge } from "../map/city-map";
import type { MapBounds } from "../map/map-format";
import type { SceneTarget } from "./scene-target";

import { createAsphaltTexture, createChevronTexture, createSidewalkTexture } from "./city-textures";
import { GeometryBuilder, type Point2 } from "./geometry-builder";
import { createSeededRandom, randomBetween } from "./seeded-random";

export const groundLevels = {
  park: 0.03,
  border: 0.06,
  road: 0.09,
  marking: 0.12,
} as const;

const waterLevel = -1.4;
const crosswalkGap = 1.5;
const areaColors = {
  park: new Color("#6fae55"),
  pitch: new Color("#5ea85f"),
  playground: new Color("#c98a5a"),
} as const;

export function toPoints(flat: readonly number[]): Point2[] {
  const points: Point2[] = [];
  for (let index = 0; index + 1 < flat.length; index += 2) {
    points.push([flat[index] ?? 0, flat[index + 1] ?? 0]);
  }
  return outward(points);
}

function outward(points: readonly Point2[]): Point2[] {
  let signedArea = 0;
  for (const [index, [x, z]] of points.entries()) {
    const [nextX, nextZ] = points[(index + 1) % points.length] ?? [x, z];
    signedArea += x * nextZ - nextX * z;
  }
  return signedArea > 0 ? points.toReversed() : [...points];
}

function onBounds(bounds: MapBounds, start: Point2, end: Point2): boolean {
  const near = 0.6;
  return (
    (Math.abs(start[0] - bounds.minimumX) < near && Math.abs(end[0] - bounds.minimumX) < near) ||
    (Math.abs(start[0] - bounds.maximumX) < near && Math.abs(end[0] - bounds.maximumX) < near) ||
    (Math.abs(start[1] - bounds.minimumZ) < near && Math.abs(end[1] - bounds.minimumZ) < near) ||
    (Math.abs(start[1] - bounds.maximumZ) < near && Math.abs(end[1] - bounds.maximumZ) < near)
  );
}

function edgeBand(start: Point2, end: Point2, near: number, far: number): Point2[] {
  const length = Math.hypot(end[0] - start[0], end[1] - start[1]) || 1;
  const normalX = -(end[1] - start[1]) / length;
  const normalZ = (end[0] - start[0]) / length;
  return [
    [start[0] + normalX * near, start[1] + normalZ * near],
    [end[0] + normalX * near, end[1] + normalZ * near],
    [end[0] + normalX * far, end[1] + normalZ * far],
    [start[0] + normalX * far, start[1] + normalZ * far],
  ];
}

interface FillerBox {
  readonly x: number;
  readonly z: number;
  readonly width: number;
  readonly depth: number;
  readonly height: number;
}

function addFiller(scene: SceneTarget, bands: readonly (readonly [Point2, Point2])[]): void {
  const random = createSeededRandom(808);
  const placements: FillerBox[] = [];
  for (const [start, end] of bands) {
    const length = Math.hypot(end[0] - start[0], end[1] - start[1]);
    const directionX = (end[0] - start[0]) / length;
    const directionZ = (end[1] - start[1]) / length;
    for (let along = 10; along < length - 10; along += 26) {
      for (let out = 34; out < 420; out += randomBetween(random, 28, 44)) {
        placements.push({
          x: start[0] + directionX * along + directionZ * out,
          z: start[1] + directionZ * along - directionX * out,
          width: randomBetween(random, 14, 24),
          depth: randomBetween(random, 14, 30),
          height: random() < 0.12 ? randomBetween(random, 70, 180) : randomBetween(random, 14, 60),
        });
      }
    }
  }
  const mesh = new InstancedMesh(
    new BoxGeometry(1, 1, 1).translate(0, 0.5, 0),
    new MeshLambertMaterial({ color: 0xffffff }),
    placements.length,
  );
  const dummy = new Object3D();
  const tint = new Color();
  placements.forEach(function place(placement, index) {
    dummy.position.set(placement.x, 0, placement.z);
    dummy.scale.set(placement.width, placement.height, placement.depth);
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
    mesh.setColorAt(index, tint.setHSL(0.07 + random() * 0.5, 0.12, 0.55 + random() * 0.2));
  });
  scene.add(mesh);
}

function addLand(scene: SceneTarget, map: CityMap): void {
  const land = toPoints(map.data.land);
  const surface = new GeometryBuilder();
  surface.addCap(land, 0, new Color("#ffffff"), 6);
  const sidewalk = createSidewalkTexture();
  sidewalk.wrapS = RepeatWrapping;
  sidewalk.wrapT = RepeatWrapping;
  const landMesh = new Mesh(surface.build(), new MeshLambertMaterial({ map: sidewalk }));
  landMesh.receiveShadow = true;
  const edges = new GeometryBuilder();
  const barriers = new GeometryBuilder();
  const outside = new GeometryBuilder();
  const bulkhead = new Color("#7b746b");
  const railing = new Color("#2f3a35");
  const fillerGround = new Color("#8e8a84");
  const cuts: [Point2, Point2][] = [];
  for (const [index, start] of land.entries()) {
    const end = land[(index + 1) % land.length];
    if (end === undefined) continue;
    edges.addPrism(
      [start, end, end, start],
      waterLevel,
      0,
      bulkhead,
      { horizontal: 1, vertical: 1 },
      false,
    );
    if (onBounds(map.bounds, start, end)) {
      cuts.push([end, start]);
      barriers.addPrism(outward(edgeBand(start, end, -1.1, -0.2)), 0, 1.15, new Color("#ffffff"), {
        horizontal: 3,
        vertical: 1.15,
      });
      outside.addCap(edgeBand(start, end, 0, 460), 0, fillerGround, null);
    } else {
      edges.addPrism(outward(edgeBand(start, end, -0.45, -0.3)), 0, 1.05, railing, {
        horizontal: 1,
        vertical: 1,
      });
    }
  }
  const edgeMesh = new Mesh(edges.build(), new MeshLambertMaterial({ vertexColors: true }));
  const barrierMesh = new Mesh(
    barriers.build(),
    new MeshLambertMaterial({ map: createChevronTexture("#f4f1ea", "#e8541e") }),
  );
  const outsideMesh = new Mesh(outside.build(), new MeshLambertMaterial({ vertexColors: true }));
  scene.add(landMesh, edgeMesh, barrierMesh, outsideMesh);
  addFiller(scene, cuts);
}

function addWater(scene: SceneTarget, map: CityMap): void {
  const water = new Mesh(
    new PlaneGeometry(9000, 9000),
    new MeshLambertMaterial({ color: 0x3b7d9c, emissive: 0x0d2a3a }),
  );
  water.rotation.x = -Math.PI / 2;
  water.position.set(
    (map.bounds.minimumX + map.bounds.maximumX) / 2,
    waterLevel,
    (map.bounds.minimumZ + map.bounds.maximumZ) / 2,
  );
  scene.add(water);
  const shore = new MeshLambertMaterial({ color: 0x8a8578 });
  for (const [x, width] of [
    [map.bounds.minimumX - 1300 - 2000, 4000],
    [map.bounds.maximumX + 700 + 2000, 4000],
  ] as const) {
    const slab = new Mesh(new BoxGeometry(width, 2, 9000), shore);
    slab.position.set(x, waterLevel + 1.2, (map.bounds.minimumZ + map.bounds.maximumZ) / 2);
    scene.add(slab);
  }
}

function addAreas(scene: SceneTarget, map: CityMap): void {
  const builder = new GeometryBuilder();
  for (const area of map.data.areas) {
    builder.addCap(toPoints(area.outline), groundLevels.park, areaColors[area.kind], null);
  }
  const mesh = new Mesh(
    builder.build(),
    new MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -1 }),
  );
  mesh.receiveShadow = true;
  scene.add(mesh);
}

function addDisc<Builder extends GeometryBuilder>(
  builder: ReadonlyValue<Builder>,
  x: number,
  z: number,
  radius: number,
  y: number,
  color: Readonly<Color>,
  uvScale: number | null,
): void {
  const points: Point2[] = [];
  for (let step = 0; step < 8; step += 1) {
    const angle = (-step / 8) * Math.PI * 2;
    points.push([x + Math.cos(angle) * radius, z + Math.sin(angle) * radius]);
  }
  builder.addCap(points, y, color, uvScale);
}

function addPolylineStrip<Builder extends GeometryBuilder>(
  builder: ReadonlyValue<Builder>,
  line: readonly number[],
  width: number,
  y: number,
  color: Readonly<Color>,
  uvScale: number,
): void {
  for (let index = 0; index + 3 < line.length; index += 2) {
    builder.addStrip(
      line[index] ?? 0,
      line[index + 1] ?? 0,
      line[index + 2] ?? 0,
      line[index + 3] ?? 0,
      width,
      y,
      color,
      uvScale,
    );
  }
  for (let index = 0; index + 1 < line.length; index += 2) {
    addDisc(builder, line[index] ?? 0, line[index + 1] ?? 0, width / 2, y, color, uvScale);
  }
}

function intersectionRadii(map: CityMap): Map<number, number> {
  const degree = new Map<number, number>();
  const widest = new Map<number, number>();
  for (const edge of map.edges) {
    for (const node of [edge.from, edge.to]) {
      degree.set(node, (degree.get(node) ?? 0) + 1);
      widest.set(node, Math.max(widest.get(node) ?? 0, edge.halfWidth));
    }
  }
  const radii = new Map<number, number>();
  for (const [node, count] of degree) {
    if (count >= 3) radii.set(node, (widest.get(node) ?? 0) + 1.2);
  }
  return radii;
}

function walkEdge(
  edge: RoadEdge,
  from: number,
  to: number,
  visit: (startX: number, startZ: number, endX: number, endZ: number) => void,
): void {
  for (let index = 0; index + 1 < edge.distances.length; index += 1) {
    const segmentStart = edge.distances[index] ?? 0;
    const segmentEnd = edge.distances[index + 1] ?? 0;
    const clippedStart = Math.max(from, segmentStart);
    const clippedEnd = Math.min(to, segmentEnd);
    if (clippedEnd - clippedStart < 0.05) continue;
    const length = segmentEnd - segmentStart;
    const startX = edge.points[index * 2] ?? 0;
    const startZ = edge.points[index * 2 + 1] ?? 0;
    const deltaX = (edge.points[index * 2 + 2] ?? 0) - startX;
    const deltaZ = (edge.points[index * 2 + 3] ?? 0) - startZ;
    const first = (clippedStart - segmentStart) / length;
    const last = (clippedEnd - segmentStart) / length;
    visit(
      startX + deltaX * first,
      startZ + deltaZ * first,
      startX + deltaX * last,
      startZ + deltaZ * last,
    );
  }
}

function addLine<Builder extends GeometryBuilder>(
  builder: ReadonlyValue<Builder>,
  edge: RoadEdge,
  from: number,
  to: number,
  offset: number,
  width: number,
  color: Readonly<Color>,
  dash: number,
): void {
  walkEdge(edge, from, to, function drawPiece(startX, startZ, endX, endZ) {
    const length = Math.hypot(endX - startX, endZ - startZ);
    const directionX = (endX - startX) / length;
    const directionZ = (endZ - startZ) / length;
    const shiftX = -directionZ * offset;
    const shiftZ = directionX * offset;
    if (dash <= 0) {
      builder.addStrip(
        startX + shiftX,
        startZ + shiftZ,
        endX + shiftX,
        endZ + shiftZ,
        width,
        groundLevels.marking,
        color,
      );
      return;
    }
    for (let along = dash * 0.5; along + dash < length; along += dash * 3) {
      builder.addStrip(
        startX + directionX * along + shiftX,
        startZ + directionZ * along + shiftZ,
        startX + directionX * (along + dash) + shiftX,
        startZ + directionZ * (along + dash) + shiftZ,
        width,
        groundLevels.marking,
        color,
      );
    }
  });
}

function addCrosswalk<Builder extends GeometryBuilder>(
  builder: ReadonlyValue<Builder>,
  map: CityMap,
  edge: RoadEdge,
  fromStart: boolean,
  distance: number,
): void {
  const sample = map.sampleEdge(edge.index, distance, fromStart);
  const white = new Color("#f4f1e8");
  const width = edge.halfWidth * 2 - 0.6;
  for (let across = -width / 2 + 0.4; across < width / 2; across += 1.25) {
    builder.addFlat(
      sample.x - sample.directionZ * across,
      sample.z + sample.directionX * across,
      sample.directionX,
      sample.directionZ,
      3.2,
      0.6,
      groundLevels.marking,
      white,
    );
  }
}

function addMarkings(scene: SceneTarget, map: CityMap): void {
  const builder = new GeometryBuilder();
  const radii = intersectionRadii(map);
  const white = new Color("#eeeae0");
  const yellow = new Color("#f5c518");
  for (const edge of map.edges) {
    if (edge.kind === "plaza" || edge.halfWidth < 2.8) continue;
    const startRadius = radii.get(edge.from) ?? 0;
    const endRadius = radii.get(edge.to) ?? 0;
    if (startRadius > 0 && edge.halfWidth > 3.2)
      addCrosswalk(builder, map, edge, true, startRadius + crosswalkGap);
    if (endRadius > 0 && edge.halfWidth > 3.2)
      addCrosswalk(builder, map, edge, false, endRadius + crosswalkGap);
    const from = startRadius > 0 ? startRadius + crosswalkGap + 2.2 : 0;
    const to = edge.length - (endRadius > 0 ? endRadius + crosswalkGap + 2.2 : 0);
    if (to - from < 4) continue;
    const width = edge.halfWidth * 2;
    if (edge.oneway === 0) {
      addLine(builder, edge, from, to, 0.18, 0.14, yellow, 0);
      addLine(builder, edge, from, to, -0.18, 0.14, yellow, 0);
      const lanes = Math.floor(edge.halfWidth / 3.3);
      for (let lane = 1; lane < lanes; lane += 1) {
        for (const side of [-1, 1])
          addLine(builder, edge, from, to, side * lane * 3.3, 0.14, white, 3);
      }
    } else {
      const lanes = Math.max(1, Math.floor(width / 3.3));
      const laneWidth = width / lanes;
      for (let lane = 1; lane < lanes; lane += 1) {
        addLine(builder, edge, from, to, -edge.halfWidth + lane * laneWidth, 0.14, white, 3);
      }
    }
  }
  const mesh = new Mesh(
    builder.build(),
    new MeshLambertMaterial({
      vertexColors: true,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    }),
  );
  mesh.receiveShadow = true;
  scene.add(mesh);
}

function addRoads(scene: SceneTarget, map: CityMap): void {
  const asphalt = new GeometryBuilder();
  const plazas = new GeometryBuilder();
  const borders = new GeometryBuilder();
  const asphaltColor = new Color("#ffffff");
  const plazaColor = new Color("#d9cdb8");
  const borderColor = new Color("#a39d94");
  for (const road of map.data.roads) {
    if (road.kind === "plaza") {
      addPolylineStrip(plazas, road.line, road.width, groundLevels.road, plazaColor, 6);
      continue;
    }
    addPolylineStrip(borders, road.line, road.width + 0.7, groundLevels.border, borderColor, 6);
    addPolylineStrip(asphalt, road.line, road.width, groundLevels.road, asphaltColor, 18);
  }
  const asphaltTexture = createAsphaltTexture(11);
  asphaltTexture.wrapS = RepeatWrapping;
  asphaltTexture.wrapT = RepeatWrapping;
  const sidewalk = createSidewalkTexture();
  sidewalk.wrapS = RepeatWrapping;
  sidewalk.wrapT = RepeatWrapping;
  const layers = [
    [
      borders,
      new MeshLambertMaterial({
        vertexColors: true,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      }),
    ],
    [
      asphalt,
      new MeshLambertMaterial({
        map: asphaltTexture,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      }),
    ],
    [
      plazas,
      new MeshLambertMaterial({
        map: sidewalk,
        vertexColors: true,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
      }),
    ],
  ] as const;
  for (const [builder, material] of layers) {
    if (builder.isEmpty) continue;
    const mesh = new Mesh(builder.build(), material);
    mesh.receiveShadow = true;
    scene.add(mesh);
  }
}

export function addCityGround(scene: SceneTarget, map: CityMap): void {
  addWater(scene, map);
  addLand(scene, map);
  addAreas(scene, map);
  addRoads(scene, map);
  addMarkings(scene, map);
}
