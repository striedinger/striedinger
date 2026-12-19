import {
  AdditiveBlending,
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
  type BufferGeometry,
  type Material,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

import type { ReadonlyValue } from "../../../../lib/values";
import type { Accessory, Racer } from "./characters";

export interface KartModel {
  readonly root: Group;
  readonly body: Group;
  readonly wheels: readonly Group[];
  readonly steeringPivots: readonly Group[];
  readonly flames: readonly Mesh[];
  readonly paint: MeshStandardMaterial;
  readonly driver: Group;
}

function paint(color: number, roughness = 0.35, metalness = 0.15): MeshStandardMaterial {
  return new MeshStandardMaterial({ color, roughness, metalness });
}

function attach<Parent extends Group, Geometry extends BufferGeometry, Surface extends Material>(
  parent: ReadonlyValue<Parent>,
  geometry: ReadonlyValue<Geometry>,
  material: ReadonlyValue<Surface>,
  position: readonly [number, number, number],
  rotation: readonly [number, number, number] = [0, 0, 0],
): Mesh {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(position[0], position[1], position[2]);
  mesh.rotation.set(rotation[0], rotation[1], rotation[2]);
  mesh.castShadow = true;
  parent.add(mesh);
  return mesh;
}

function addAccessory<Head extends Group>(
  head: ReadonlyValue<Head>,
  accessory: Accessory,
  racer: Racer,
): void {
  const skin = paint(racer.skinColor, 0.7, 0);
  switch (accessory) {
    case "cat-ears":
      for (const side of [-1, 1]) {
        attach(
          head,
          new ConeGeometry(0.22, 0.48, 4),
          skin,
          [side * 0.33, 0.62, 0],
          [0, 0, -side * 0.3],
        );
        attach(
          head,
          new ConeGeometry(0.11, 0.26, 4),
          paint(0xffb3c1, 0.8, 0),
          [side * 0.33, 0.6, 0.06],
          [0, 0, -side * 0.3],
        );
      }
      break;
    case "beak":
      attach(
        head,
        new ConeGeometry(0.17, 0.55, 8),
        paint(0xf2a93b, 0.6, 0),
        [0, -0.05, 0.68],
        [Math.PI / 2, 0, 0],
      );
      break;
    case "chef-hat":
      attach(
        head,
        new CylinderGeometry(0.42, 0.38, 0.5, 14),
        paint(0xffffff, 0.9, 0),
        [0, 0.68, 0],
      );
      attach(head, new SphereGeometry(0.52, 14, 10), paint(0xffffff, 0.9, 0), [0, 1.02, 0]);
      break;
    case "cab-cap":
      attach(
        head,
        new SphereGeometry(0.6, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2),
        paint(0x2e6fd8, 0.6, 0),
        [0, 0.12, 0],
      );
      attach(head, new BoxGeometry(0.75, 0.07, 0.5), paint(0x2e6fd8, 0.6, 0), [0, 0.14, 0.5]);
      break;
    case "crown":
      for (let spike = 0; spike < 7; spike += 1) {
        const angle = -Math.PI / 2 + (spike - 3) * 0.45;
        attach(
          head,
          new ConeGeometry(0.1, 0.6, 4),
          paint(0x8fe0cf, 0.5, 0.2),
          [Math.cos(angle) * 0.45, 0.6, -Math.sin(angle) * 0.45],
          [Math.sin(angle) * 0.5, 0, -Math.cos(angle) * 0.5],
        );
      }
      break;
    case "round-ears":
      for (const side of [-1, 1])
        attach(head, new SphereGeometry(0.25, 12, 8), paint(0xd88c9a, 0.7, 0), [
          side * 0.46,
          0.5,
          -0.05,
        ]);
      attach(head, new SphereGeometry(0.11, 8, 6), paint(0xff7aa2, 0.6, 0), [0, -0.05, 0.6]);
      break;
    case "beanie":
      attach(
        head,
        new SphereGeometry(0.62, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2),
        paint(0x7a3fb0, 0.9, 0),
        [0, 0.08, 0],
      );
      attach(head, new SphereGeometry(0.17, 8, 6), paint(0xffffff, 0.9, 0), [0, 0.74, 0]);
      break;
    case "conductor-hat":
      attach(head, new CylinderGeometry(0.6, 0.62, 0.36, 14), paint(0x1d3557, 0.6, 0), [0, 0.5, 0]);
      attach(head, new BoxGeometry(0.8, 0.07, 0.42), paint(0x111111, 0.4, 0), [0, 0.36, 0.48]);
      attach(head, new BoxGeometry(0.3, 0.14, 0.05), paint(0xffcc00, 0.3, 0.6), [0, 0.55, 0.6]);
      break;
    default:
      break;
  }
}

function buildDriver(racer: Racer): Group {
  const driver = new Group();
  driver.position.set(0, 1.05, -0.25);
  const shirt = paint(racer.shirtColor, 0.8, 0);
  attach(driver, new CylinderGeometry(0.48, 0.6, 0.95, 12), shirt, [0, 0.45, 0]);
  for (const side of [-1, 1]) {
    attach(
      driver,
      new CylinderGeometry(0.14, 0.14, 0.9, 8),
      shirt,
      [side * 0.48, 0.55, 0.42],
      [1.1, 0, side * 0.2],
    );
    attach(driver, new SphereGeometry(0.16, 8, 6), paint(racer.skinColor, 0.7, 0), [
      side * 0.38,
      0.38,
      0.82,
    ]);
  }
  const head = new Group();
  head.position.set(0, 1.35, 0.05);
  driver.add(head);
  attach(head, new SphereGeometry(0.6, 18, 14), paint(racer.skinColor, 0.7, 0), [0, 0, 0]);
  for (const side of [-1, 1]) {
    attach(head, new SphereGeometry(0.14, 10, 8), paint(0xffffff, 0.3, 0), [side * 0.21, 0.1, 0.5]);
    attach(head, new SphereGeometry(0.07, 8, 6), paint(0x111111, 0.2, 0), [side * 0.21, 0.1, 0.61]);
  }
  addAccessory(head, racer.accessory, racer);
  return driver;
}

export function createKartModel(racer: Racer): KartModel {
  const root = new Group();
  const body = new Group();
  root.add(body);
  const bodyPaint = paint(racer.bodyColor, 0.28, 0.35);
  const trim = paint(racer.trimColor, 0.4, 0.2);
  const dark = paint(0x1b1d22, 0.6, 0.2);
  const chrome = paint(0xd9dde3, 0.15, 0.95);
  attach(body, new RoundedBoxGeometry(2.3, 0.62, 3.3, 3, 0.22), bodyPaint, [0, 0.72, 0]);
  attach(body, new RoundedBoxGeometry(1.7, 0.48, 1.25, 3, 0.2), trim, [0, 0.62, 1.95]);
  attach(body, new RoundedBoxGeometry(2.7, 0.28, 0.42, 2, 0.12), dark, [0, 0.45, 2.55]);
  for (const side of [-1, 1]) {
    attach(body, new RoundedBoxGeometry(0.5, 0.5, 2, 2, 0.18), trim, [side * 1.25, 0.62, -0.1]);
  }
  attach(body, new RoundedBoxGeometry(1.5, 1.05, 0.35, 2, 0.12), dark, [0, 1.3, -0.95]);
  attach(body, new TorusGeometry(0.32, 0.06, 6, 16), dark, [0, 1.35, 0.75], [-0.9, 0, 0]);
  for (const side of [-1, 1]) {
    attach(body, new BoxGeometry(0.12, 0.8, 0.12), dark, [side * 0.8, 1.2, -1.75]);
  }
  attach(
    body,
    new RoundedBoxGeometry(2.3, 0.14, 0.7, 2, 0.06),
    bodyPaint,
    [0, 1.62, -1.85],
    [-0.15, 0, 0],
  );
  const flames: Mesh[] = [];
  const flameMaterial = new MeshBasicMaterial({
    color: 0xff9a3c,
    transparent: true,
    opacity: 0.9,
    blending: AdditiveBlending,
    depthWrite: false,
    toneMapped: false,
  });
  for (const side of [-0.48, 0.48]) {
    attach(
      body,
      new CylinderGeometry(0.17, 0.22, 0.75, 10),
      chrome,
      [side, 0.82, -1.85],
      [Math.PI / 2, 0, 0],
    );
    const flame = new Mesh(new ConeGeometry(0.22, 1.3, 10), flameMaterial);
    flame.rotation.x = -Math.PI / 2;
    flame.position.set(side, 0.82, -2.75);
    flame.visible = false;
    body.add(flame);
    flames.push(flame);
  }
  const wheels: Group[] = [];
  const steeringPivots: Group[] = [];
  const tire = paint(0x16171a, 0.9, 0);
  for (const [x, z] of [
    [-1.3, 1.2],
    [1.3, 1.2],
    [-1.3, -1.15],
    [1.3, -1.15],
  ] as const) {
    const pivot = new Group();
    pivot.position.set(x, 0.58, z);
    root.add(pivot);
    const wheel = new Group();
    pivot.add(wheel);
    const width = z < 0 ? 0.62 : 0.5;
    attach(
      wheel,
      new CylinderGeometry(0.58, 0.58, width, 16),
      tire,
      [0, 0, 0],
      [0, 0, Math.PI / 2],
    );
    attach(
      wheel,
      new CylinderGeometry(0.3, 0.3, width + 0.04, 10),
      chrome,
      [0, 0, 0],
      [0, 0, Math.PI / 2],
    );
    attach(wheel, new BoxGeometry(width + 0.06, 0.12, 0.5), dark, [0, 0, 0]);
    wheels.push(wheel);
    if (z > 0) steeringPivots.push(pivot);
  }
  const driver = buildDriver(racer);
  body.add(driver);
  return { root, body, wheels, steeringPivots, flames, paint: bodyPaint, driver };
}
