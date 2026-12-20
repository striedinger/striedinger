import {
  BackSide,
  CapsuleGeometry,
  DataTexture,
  Euler,
  Float32BufferAttribute,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshToonMaterial,
  NearestFilter,
  Quaternion,
  RedFormat,
  Vector3,
  type BufferGeometry,
  type Group,
  Color,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

import type { ReadonlyValue } from "../lib/values";

export type Vector = readonly [number, number, number];

const noRotation: Vector = [0, 0, 0];
const unitScale: Vector = [1, 1, 1];
const upAxis = new Vector3(0, 1, 0);

const toonGradient = new DataTexture(new Uint8Array([96, 168, 222, 255]), 4, 1, RedFormat);
toonGradient.minFilter = NearestFilter;
toonGradient.magFilter = NearestFilter;
toonGradient.needsUpdate = true;

const outlineMaterial = new MeshBasicMaterial({ color: 0x1c1626, side: BackSide });
const outlineThickness = 0.042;

export interface BakedParts {
  readonly surface: BufferGeometry;
  readonly outline: BufferGeometry;
}

function composeTransform(position: Vector, rotation: Vector, scale: Vector): Matrix4 {
  return new Matrix4().compose(
    new Vector3(position[0], position[1], position[2]),
    new Quaternion().setFromEuler(new Euler(rotation[0], rotation[1], rotation[2])),
    new Vector3(scale[0], scale[1], scale[2]),
  );
}

export function createToonMaterial(): MeshToonMaterial {
  return new MeshToonMaterial({ vertexColors: true, gradientMap: toonGradient });
}

export class PartList {
  private readonly geometries: BufferGeometry[] = [];
  private readonly outlineWeights: number[] = [];

  add<Geometry extends BufferGeometry>(
    geometry: ReadonlyValue<Geometry>,
    color: number,
    position: Vector,
    rotation: Vector = noRotation,
    scale: Vector = unitScale,
  ): void {
    this.push(geometry, color, composeTransform(position, rotation, scale), 1);
  }

  addDetail<Geometry extends BufferGeometry>(
    geometry: ReadonlyValue<Geometry>,
    color: number,
    position: Vector,
    rotation: Vector = noRotation,
    scale: Vector = unitScale,
  ): void {
    this.push(geometry, color, composeTransform(position, rotation, scale), 0);
  }

  addLimb(from: Vector, to: Vector, radius: number, color: number): void {
    const start = new Vector3(from[0], from[1], from[2]);
    const direction = new Vector3(to[0], to[1], to[2]).sub(start);
    const length = direction.length();
    const transform = new Matrix4().compose(
      start.addScaledVector(direction, 0.5),
      new Quaternion().setFromUnitVectors(upAxis, direction.normalize()),
      new Vector3(1, 1, 1),
    );
    this.push(new CapsuleGeometry(radius, Math.max(0.01, length), 4, 10), color, transform, 1);
  }

  build(): BakedParts {
    const surface = mergeGeometries(this.geometries);
    const outline = surface.clone();
    const positions = outline.getAttribute("position");
    const normals = outline.getAttribute("normal");
    for (let index = 0; index < positions.count; index += 1) {
      const thickness = (this.outlineWeights[index] ?? 0) * outlineThickness;
      positions.setXYZ(
        index,
        positions.getX(index) + normals.getX(index) * thickness,
        positions.getY(index) + normals.getY(index) * thickness,
        positions.getZ(index) + normals.getZ(index) * thickness,
      );
    }
    outline.deleteAttribute("color");
    return { surface, outline };
  }

  private push<Geometry extends BufferGeometry, Transform extends Matrix4>(
    geometry: ReadonlyValue<Geometry>,
    color: number,
    transform: ReadonlyValue<Transform>,
    outlineWeight: number,
  ): void {
    const shaped = geometry.index === null ? geometry.clone() : geometry.toNonIndexed();
    shaped.deleteAttribute("uv");
    shaped.applyMatrix4(transform);
    const tint = new Color(color);
    const count = shaped.getAttribute("position").count;
    const colors = new Float32Array(count * 3);
    for (let index = 0; index < count; index += 1) {
      colors[index * 3] = tint.r;
      colors[index * 3 + 1] = tint.g;
      colors[index * 3 + 2] = tint.b;
    }
    shaped.setAttribute("color", new Float32BufferAttribute(colors, 3));
    for (let index = 0; index < count; index += 1) this.outlineWeights.push(outlineWeight);
    this.geometries.push(shaped);
  }
}

export function bakeParts<Parent extends Group, Surface extends MeshToonMaterial>(
  parent: ReadonlyValue<Parent>,
  parts: Readonly<PartList>,
  material: ReadonlyValue<Surface>,
): void {
  const { surface, outline: outlineGeometry } = parts.build();
  const mesh = new Mesh(surface, material);
  mesh.castShadow = true;
  const outline = new Mesh(outlineGeometry, outlineMaterial);
  parent.add(mesh, outline);
}

export function surfacePoint(radius: number, yaw: number, pitch: number): Vector {
  return [
    radius * Math.cos(pitch) * Math.sin(yaw),
    radius * Math.sin(pitch),
    radius * Math.cos(pitch) * Math.cos(yaw),
  ];
}
