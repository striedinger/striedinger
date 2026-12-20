import { BufferGeometry, Float32BufferAttribute, ShapeUtils, Vector2, type Color } from "three";

export type Point2 = readonly [number, number];

export interface UvScale {
  readonly horizontal: number;
  readonly vertical: number;
  readonly snap?: number;
  readonly offset?: number;
}

const roofUv: Point2 = [0.02, 0.98];
const unitUv: UvScale = { horizontal: 1, vertical: 1 };

export class GeometryBuilder {
  private readonly positions: number[] = [];
  private readonly normals: number[] = [];
  private readonly uvs: number[] = [];
  private readonly colors: number[] = [];
  private readonly indices: number[] = [];

  get isEmpty(): boolean {
    return this.indices.length === 0;
  }

  addQuad(
    corners: readonly (readonly [number, number, number])[],
    normal: readonly [number, number, number],
    quadUvs: readonly Point2[],
    color: Readonly<Color>,
  ): void {
    const offset = this.positions.length / 3;
    corners.forEach((corner, index) => {
      this.positions.push(corner[0], corner[1], corner[2]);
      this.normals.push(normal[0], normal[1], normal[2]);
      const uv = quadUvs[index] ?? roofUv;
      this.uvs.push(uv[0], uv[1]);
      this.colors.push(color.r, color.g, color.b);
    });
    this.indices.push(offset, offset + 1, offset + 2, offset, offset + 2, offset + 3);
  }

  addPrism(
    footprint: readonly Point2[],
    bottom: number,
    top: number,
    color: Readonly<Color>,
    scale: UvScale,
    withRoof = true,
  ): void {
    let along = 0;
    for (let index = 0; index < footprint.length; index += 1) {
      const start = footprint[index];
      const end = footprint[(index + 1) % footprint.length];
      if (start === undefined || end === undefined) continue;
      const edgeX = end[0] - start[0];
      const edgeZ = end[1] - start[1];
      const length = Math.hypot(edgeX, edgeZ);
      if (length < 0.01) continue;
      const normal: [number, number, number] = [-edgeZ / length, 0, edgeX / length];
      let u0 = along / scale.horizontal;
      let u1 = (along + length) / scale.horizontal;
      let v0 = bottom / scale.vertical;
      let v1 = top / scale.vertical;
      if (scale.snap !== undefined) {
        const cells = Math.round(length / (scale.horizontal / scale.snap));
        const firstCell = (scale.offset ?? 0) + Math.round(along);
        u0 = (firstCell + (cells === 0 ? 0.05 : 0)) / scale.snap;
        u1 = (firstCell + (cells === 0 ? 0.05 : cells)) / scale.snap;
        v0 = 0;
        v1 = Math.max(1, Math.round((top - bottom) / (scale.vertical / scale.snap))) / scale.snap;
      }
      this.addQuad(
        [
          [start[0], bottom, start[1]],
          [end[0], bottom, end[1]],
          [end[0], top, end[1]],
          [start[0], top, start[1]],
        ],
        normal,
        [
          [u0, v0],
          [u1, v0],
          [u1, v1],
          [u0, v1],
        ],
        color,
      );
      along += length;
    }
    if (withRoof) this.addCap(footprint, top, color, null);
  }

  addCap(
    footprint: readonly Point2[],
    height: number,
    color: Readonly<Color>,
    worldUvScale: number | null,
  ): void {
    if (footprint.length < 3) return;
    const contour = footprint.map(function toVector([x, z]) {
      return new Vector2(x, z);
    });
    const offset = this.positions.length / 3;
    for (const [x, z] of footprint) {
      this.positions.push(x, height, z);
      this.normals.push(0, 1, 0);
      if (worldUvScale === null) this.uvs.push(roofUv[0], roofUv[1]);
      else this.uvs.push(x / worldUvScale, z / worldUvScale);
      this.colors.push(color.r, color.g, color.b);
    }
    for (const [first, second, third] of ShapeUtils.triangulateShape(contour, [])) {
      if (first === undefined || second === undefined || third === undefined) continue;
      const a = contour[first];
      const b = contour[second];
      const c = contour[third];
      if (a === undefined || b === undefined || c === undefined) continue;
      const facingUp = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) < 0;
      if (facingUp) this.indices.push(offset + first, offset + second, offset + third);
      else this.indices.push(offset + first, offset + third, offset + second);
    }
  }

  addBox(
    minimumX: number,
    maximumX: number,
    minimumZ: number,
    maximumZ: number,
    bottom: number,
    top: number,
    color: Readonly<Color>,
    scale: UvScale = unitUv,
  ): void {
    this.addPrism(
      [
        [minimumX, maximumZ],
        [maximumX, maximumZ],
        [maximumX, minimumZ],
        [minimumX, minimumZ],
      ],
      bottom,
      top,
      color,
      scale,
    );
  }

  addFlat(
    centerX: number,
    centerZ: number,
    directionX: number,
    directionZ: number,
    length: number,
    width: number,
    height: number,
    color: Readonly<Color>,
    worldUvScale = 0,
  ): void {
    const perpendicularX = -directionZ;
    const perpendicularZ = directionX;
    const halfLength = length / 2;
    const halfWidth = width / 2;
    const corner = (along: number, across: number): readonly [number, number, number] => [
      centerX + directionX * along + perpendicularX * across,
      height,
      centerZ + directionZ * along + perpendicularZ * across,
    ];
    const corners = [
      corner(-halfLength, -halfWidth),
      corner(-halfLength, halfWidth),
      corner(halfLength, halfWidth),
      corner(halfLength, -halfWidth),
    ];
    const uvsForCorners = corners.map(function toUv(point): Point2 {
      return worldUvScale > 0 ? [point[0] / worldUvScale, point[2] / worldUvScale] : [0, 0];
    });
    this.addQuad(corners, [0, 1, 0], uvsForCorners, color);
  }

  addStrip(
    startX: number,
    startZ: number,
    endX: number,
    endZ: number,
    width: number,
    height: number,
    color: Readonly<Color>,
    worldUvScale = 0,
    maximumPieceLength = 40,
  ): void {
    const deltaX = endX - startX;
    const deltaZ = endZ - startZ;
    const length = Math.hypot(deltaX, deltaZ);
    if (length === 0) return;
    const pieces = Math.max(1, Math.ceil(length / maximumPieceLength));
    for (let piece = 0; piece < pieces; piece += 1) {
      const amount = (piece + 0.5) / pieces;
      this.addFlat(
        startX + deltaX * amount,
        startZ + deltaZ * amount,
        deltaX / length,
        deltaZ / length,
        length / pieces + 0.02,
        width,
        height,
        color,
        worldUvScale,
      );
    }
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute("normal", new Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute("uv", new Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute("color", new Float32BufferAttribute(this.colors, 3));
    geometry.setIndex(this.indices);
    geometry.computeBoundingSphere();
    return geometry;
  }
}

export function polygonArea(polygon: readonly Point2[]): number {
  let area = 0;
  for (let index = 0; index < polygon.length; index += 1) {
    const current = polygon[index];
    const next = polygon[(index + 1) % polygon.length];
    if (current === undefined || next === undefined) continue;
    area += current[0] * next[1] - next[0] * current[1];
  }
  return Math.abs(area) / 2;
}
