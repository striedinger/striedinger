import {
  AdditiveBlending,
  BoxGeometry,
  CapsuleGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  SphereGeometry,
  TorusGeometry,
  Vector2,
  type MeshToonMaterial,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

import type { ReadonlyValue } from "../lib/values";
import type { Racer } from "./characters";

import { createDriverModel } from "./driver-model";
import { bakeParts, createToonMaterial, PartList } from "./toon-parts";

export interface KartModel {
  readonly root: Group;
  readonly body: Group;
  readonly wheels: readonly Group[];
  readonly steeringPivots: readonly Group[];
  readonly steeringWheel: Group;
  readonly flames: readonly Mesh[];
  readonly paint: MeshToonMaterial;
  readonly driver: Group;
  readonly head: Group;
}

const darkColor = 0x2a2d36;
const metalColor = 0x50566a;
const chromeColor = 0xd4d9e2;
const tireColor = 0x1d1e22;
const wheelPositions = [
  [-1.3, 1.25],
  [1.3, 1.25],
  [-1.32, -1.2],
  [1.32, -1.2],
] as const;

function tireProfile(width: number): Vector2[] {
  const half = width / 2;
  return [
    new Vector2(0.3, -half),
    new Vector2(0.5, -half),
    new Vector2(0.56, -half + 0.05),
    new Vector2(0.6, -half + 0.13),
    new Vector2(0.6, half - 0.13),
    new Vector2(0.56, half - 0.05),
    new Vector2(0.5, half),
    new Vector2(0.3, half),
  ];
}

function addChassis(parts: Readonly<PartList>, racer: Racer): void {
  const body = racer.bodyColor;
  const trim = racer.trimColor;
  parts.add(new RoundedBoxGeometry(2.1, 0.22, 3.7, 2, 0.08), darkColor, [0, 0.42, 0]);
  parts.add(new RoundedBoxGeometry(1.6, 0.62, 1.6, 4, 0.28), body, [0, 0.8, 1.4], [0.12, 0, 0]);
  parts.add(new RoundedBoxGeometry(1.2, 0.3, 0.7, 3, 0.14), body, [0, 1.08, 0.7], [-0.25, 0, 0]);
  parts.add(new RoundedBoxGeometry(2.3, 0.22, 0.55, 3, 0.1), trim, [0, 0.5, 2.25]);
  for (const side of [-1, 1]) {
    parts.add(new RoundedBoxGeometry(0.14, 0.34, 0.6, 2, 0.06), trim, [side * 1.12, 0.6, 2.25]);
    parts.add(
      new SphereGeometry(0.14, 14, 10),
      0xfff4c2,
      [side * 0.52, 0.86, 2.17],
      [0, 0, 0],
      [1, 0.8, 0.45],
    );
    parts.add(new RoundedBoxGeometry(0.62, 0.64, 2.1, 3, 0.26), body, [side * 1.0, 0.74, -0.3]);
    parts.add(new RoundedBoxGeometry(0.64, 0.1, 1.7, 2, 0.04), trim, [side * 1.0, 1.06, -0.3]);
    parts.add(new RoundedBoxGeometry(0.08, 0.3, 0.7, 2, 0.03), darkColor, [
      side * 1.31,
      0.74,
      0.15,
    ]);
    parts.add(new BoxGeometry(0.1, 0.7, 0.12), darkColor, [side * 0.75, 1.55, -1.95]);
    parts.add(new RoundedBoxGeometry(0.08, 0.5, 0.8, 2, 0.03), trim, [side * 1.27, 1.86, -1.98]);
    parts.add(
      new CylinderGeometry(0.13, 0.17, 0.8, 14),
      chromeColor,
      [side * 0.42, 1.06, -2.0],
      [0.35 - Math.PI / 2, 0, 0],
    );
    parts.add(
      new TorusGeometry(0.13, 0.035, 6, 14),
      darkColor,
      [side * 0.42, 1.19, -2.38],
      [Math.PI + 0.35, 0, 0],
    );
  }
  parts.add(new CylinderGeometry(0.34, 0.34, 0.04, 24), 0xffffff, [0, 1.12, 1.28], [0.12, 0, 0]);
  parts.add(new CylinderGeometry(0.22, 0.22, 0.05, 20), trim, [0, 1.13, 1.28], [0.12, 0, 0]);
  parts.add(new RoundedBoxGeometry(1.15, 0.24, 0.95, 3, 0.1), darkColor, [0, 0.88, -0.55]);
  parts.add(
    new RoundedBoxGeometry(1.25, 1.15, 0.28, 3, 0.12),
    darkColor,
    [0, 1.42, -1.08],
    [-0.16, 0, 0],
  );
  parts.add(new RoundedBoxGeometry(1.3, 0.12, 0.3, 2, 0.05), trim, [0, 2.0, -1.18], [-0.16, 0, 0]);
  parts.add(new RoundedBoxGeometry(1.35, 0.6, 0.85, 3, 0.16), metalColor, [0, 0.98, -1.6]);
  for (let fin = -2; fin <= 2; fin += 1) {
    parts.add(new BoxGeometry(0.06, 0.12, 0.7), chromeColor, [fin * 0.2, 1.32, -1.6]);
  }
  parts.add(new CapsuleGeometry(0.17, 2.1, 4, 10), trim, [0, 0.5, -2.2], [0, 0, Math.PI / 2]);
  parts.add(new RoundedBoxGeometry(2.6, 0.13, 0.7, 2, 0.05), body, [0, 1.94, -1.98], [-0.12, 0, 0]);
  parts.addLimb([0, 1.0, 1.0], [0, 1.42, 0.5], 0.05, darkColor);
}

function createSteeringWheel<Surface extends MeshToonMaterial>(
  trim: number,
  material: ReadonlyValue<Surface>,
): { readonly mount: Group; readonly wheel: Group } {
  const mount = new Group();
  mount.position.set(0, 1.48, 0.44);
  mount.rotation.x = -0.55;
  const wheel = new Group();
  mount.add(wheel);
  const parts = new PartList();
  parts.add(new TorusGeometry(0.3, 0.055, 8, 24), 0x26262c, [0, 0, 0]);
  parts.add(new BoxGeometry(0.56, 0.06, 0.04), 0x26262c, [0, 0, 0]);
  parts.add(new BoxGeometry(0.06, 0.28, 0.04), 0x26262c, [0, -0.14, 0]);
  parts.add(new CylinderGeometry(0.1, 0.1, 0.08, 16), trim, [0, 0, 0.02], [Math.PI / 2, 0, 0]);
  bakeParts(wheel, parts, material);
  return { mount, wheel };
}

function createWheel<Surface extends MeshToonMaterial>(
  width: number,
  racer: Racer,
  material: ReadonlyValue<Surface>,
): Group {
  const wheel = new Group();
  const parts = new PartList();
  const axle: readonly [number, number, number] = [0, 0, Math.PI / 2];
  parts.add(new LatheGeometry(tireProfile(width), 22), tireColor, [0, 0, 0], axle);
  parts.add(new CylinderGeometry(0.32, 0.32, width * 0.82, 18), chromeColor, [0, 0, 0], axle);
  parts.add(new CylinderGeometry(0.13, 0.13, width * 0.9, 12), racer.trimColor, [0, 0, 0], axle);
  for (let spoke = 0; spoke < 5; spoke += 1) {
    const angle = (spoke / 5) * Math.PI * 2;
    parts.add(
      new BoxGeometry(width * 0.86, 0.07, 0.36),
      racer.bodyColor,
      [0, Math.sin(angle) * 0.16, Math.cos(angle) * 0.16],
      [angle, 0, 0],
    );
  }
  bakeParts(wheel, parts, material);
  return wheel;
}

function createFlames<Parent extends Group>(body: Readonly<Parent>): Mesh[] {
  const flameMaterial = new MeshBasicMaterial({
    color: 0xff9a3c,
    transparent: true,
    opacity: 0.9,
    blending: AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  return [-0.42, 0.42].map(function createFlame(side) {
    const flame = new Mesh(new ConeGeometry(0.2, 1.3, 10), flameMaterial);
    flame.rotation.x = 0.35 - Math.PI / 2;
    flame.position.set(side, 1.42, -2.95);
    flame.visible = false;
    body.add(flame);
    return flame;
  });
}

export const kartModelScale = 0.55;

export function createKartModel(racer: Racer): KartModel {
  const root = new Group();
  const body = new Group();
  root.add(body);
  const material = createToonMaterial();
  const chassis = new PartList();
  addChassis(chassis, racer);
  bakeParts(body, chassis, material);
  const steering = createSteeringWheel(racer.trimColor, material);
  body.add(steering.mount);
  const flames = createFlames(body);
  const wheels: Group[] = [];
  const steeringPivots: Group[] = [];
  for (const [x, z] of wheelPositions) {
    const pivot = new Group();
    pivot.position.set(x, 0.6, z);
    root.add(pivot);
    const wheel = createWheel(z < 0 ? 0.66 : 0.52, racer, material);
    pivot.add(wheel);
    wheels.push(wheel);
    if (z > 0) steeringPivots.push(pivot);
  }
  const { driver, head } = createDriverModel(racer, material);
  driver.position.set(0, 0.95, -0.6);
  driver.scale.setScalar(0.88);
  body.add(driver);
  return {
    root,
    body,
    wheels,
    steeringPivots,
    steeringWheel: steering.wheel,
    flames,
    paint: material,
    driver,
    head,
  };
}
