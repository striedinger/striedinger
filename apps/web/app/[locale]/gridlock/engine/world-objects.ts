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
  Sprite,
  SpriteMaterial,
  type Texture,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

import type { ReadonlyValue } from "../../../../lib/values";
import type { ProjectileKind } from "./items";
import type { SceneTarget } from "./scene-target";

import { createGlowTexture } from "./city-textures";
import { routePointAt, streetZ, lapLength } from "./track";

export interface AppleBox {
  readonly x: number;
  readonly z: number;
  readonly group: Group;
  cooldown: number;
}

function createApple<Glow extends Texture>(glow: ReadonlyValue<Glow>): Group {
  const group = new Group();
  const apple = new Mesh(
    new SphereGeometry(1.15, 20, 14),
    new MeshStandardMaterial({
      color: 0xe0242e,
      roughness: 0.25,
      metalness: 0.1,
      emissive: 0x4a0808,
    }),
  );
  apple.scale.y = 0.9;
  apple.castShadow = true;
  group.add(apple);
  const stem = new Mesh(
    new CylinderGeometry(0.08, 0.1, 0.6, 6),
    new MeshStandardMaterial({ color: 0x5b3a1e }),
  );
  stem.position.y = 1.2;
  group.add(stem);
  const leaf = new Mesh(
    new SphereGeometry(0.4, 10, 6),
    new MeshStandardMaterial({ color: 0x3fae4a }),
  );
  leaf.scale.set(1, 0.3, 0.55);
  leaf.position.set(0.35, 1.25, 0);
  group.add(leaf);
  const halo = new Sprite(
    new SpriteMaterial({
      map: glow,
      color: 0xffd36b,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      opacity: 0.6,
    }),
  );
  halo.scale.set(5, 5, 1);
  group.add(halo);
  return group;
}

export class AppleField {
  readonly boxes: readonly AppleBox[];

  constructor(scene: SceneTarget) {
    const glow = createGlowTexture();
    const boxes: AppleBox[] = [];
    for (const fraction of [0.12, 0.33, 0.55, 0.78, 0.92]) {
      const point = routePointAt(fraction * lapLength);
      const sideX = -point.directionZ;
      const sideZ = point.directionX;
      for (const lane of [-0.62, -0.21, 0.21, 0.62]) {
        const group = createApple(glow);
        const x = point.x + sideX * lane * point.halfWidth * 1.25;
        const z = point.z + sideZ * lane * point.halfWidth * 1.25;
        group.position.set(x, 1.7, z);
        scene.add(group);
        boxes.push({ x, z, group, cooldown: 0 });
      }
    }
    this.boxes = boxes;
  }

  animate(deltaTime: number, time: number): void {
    for (const box of this.boxes) {
      box.cooldown = Math.max(0, box.cooldown - deltaTime);
      const ready = box.cooldown <= 0;
      const scale = ready ? 1 : box.cooldown < 0.4 ? 1 - box.cooldown / 0.4 : 0;
      box.group.visible = scale > 0;
      box.group.scale.setScalar(scale);
      box.group.rotation.y += deltaTime * 2;
      box.group.position.y = 1.7 + Math.sin(time * 3 + box.x) * 0.25;
    }
  }
}

export interface TrafficCab {
  readonly street: number;
  readonly speed: number;
  readonly phase: number;
  readonly group: Group;
  x: number;
  z: number;
  direction: number;
}

const cabStreets = [36, 38, 40, 43, 44, 47, 48, 50, 52, 54] as const;
const cabMinimumX = -120;
const cabMaximumX = 230;

function createCabModel(): Group {
  const group = new Group();
  const yellow = new MeshStandardMaterial({ color: 0xffc61a, roughness: 0.35, metalness: 0.2 });
  const glass = new MeshStandardMaterial({ color: 0x1f2833, roughness: 0.1, metalness: 0.6 });
  const body = new Mesh(new RoundedBoxGeometry(5.8, 1.3, 2.6, 2, 0.3), yellow);
  body.position.y = 1.05;
  body.castShadow = true;
  group.add(body);
  const cabin = new Mesh(new RoundedBoxGeometry(3.2, 1.05, 2.3, 2, 0.28), glass);
  cabin.position.set(-0.3, 2.1, 0);
  cabin.castShadow = true;
  group.add(cabin);
  const sign = new Mesh(
    new BoxGeometry(1.2, 0.45, 0.5),
    new MeshBasicMaterial({ color: 0xfff3b0, toneMapped: false }),
  );
  sign.position.set(-0.3, 2.85, 0);
  group.add(sign);
  const headlights = new MeshBasicMaterial({ color: 0xfff8e0, toneMapped: false });
  for (const side of [-0.8, 0.8]) {
    const light = new Mesh(new BoxGeometry(0.1, 0.3, 0.5), headlights);
    light.position.set(2.92, 1.1, side);
    group.add(light);
  }
  const tire = new MeshStandardMaterial({ color: 0x111111, roughness: 0.9 });
  for (const [x, z] of [
    [-1.8, -1.3],
    [1.8, -1.3],
    [-1.8, 1.3],
    [1.8, 1.3],
  ] as const) {
    const wheel = new Mesh(new CylinderGeometry(0.52, 0.52, 0.4, 12), tire);
    wheel.rotation.x = Math.PI / 2;
    wheel.position.set(x, 0.52, z);
    group.add(wheel);
  }
  return group;
}

export class TrafficFleet {
  readonly cabs: readonly TrafficCab[];

  constructor(scene: SceneTarget) {
    this.cabs = cabStreets.map(function createCab(street, index) {
      const group = createCabModel();
      scene.add(group);
      return {
        street,
        speed: 15 + (index % 4) * 2.5,
        phase: index * 97,
        group,
        x: 0,
        z: streetZ(street),
        direction: 1,
      };
    });
  }

  update(worldSeconds: number): void {
    const span = cabMaximumX - cabMinimumX;
    for (const cab of this.cabs) {
      const travel = (worldSeconds * cab.speed + cab.phase) % (span * 2);
      cab.direction = travel < span ? 1 : -1;
      cab.x = travel < span ? cabMinimumX + travel : cabMaximumX - (travel - span);
      cab.z = streetZ(cab.street) + cab.direction * 3.6;
      cab.group.position.set(cab.x, 0, cab.z);
      cab.group.rotation.y = cab.direction > 0 ? 0 : Math.PI;
    }
  }
}

export function createProjectileModel(kind: ProjectileKind): Group {
  const group = new Group();
  if (kind === "pizza") {
    const slice = new Mesh(
      new CylinderGeometry(1.6, 1.6, 0.25, 3),
      new MeshStandardMaterial({ color: 0xffc94d, roughness: 0.6 }),
    );
    slice.scale.z = 0.6;
    group.add(slice);
    const crust = new Mesh(
      new RoundedBoxGeometry(2.6, 0.45, 0.55, 2, 0.18),
      new MeshStandardMaterial({ color: 0xb5651d }),
    );
    crust.position.z = -0.55;
    group.add(crust);
    for (const [x, z] of [
      [-0.4, -0.1],
      [0.4, -0.1],
      [0, 0.35],
    ] as const) {
      const pepperoni = new Mesh(
        new CylinderGeometry(0.22, 0.22, 0.3, 10),
        new MeshStandardMaterial({ color: 0xc1121f }),
      );
      pepperoni.position.set(x, 0.05, z);
      group.add(pepperoni);
    }
  } else if (kind === "hubcap") {
    group.add(
      new Mesh(
        new CylinderGeometry(1, 1, 0.25, 18),
        new MeshStandardMaterial({ color: 0xe5e8ee, metalness: 0.95, roughness: 0.15 }),
      ),
    );
    group.add(
      new Mesh(
        new CylinderGeometry(0.35, 0.35, 0.36, 10),
        new MeshStandardMaterial({ color: 0x5c6370, metalness: 0.6 }),
      ),
    );
  } else {
    const feathers = new MeshStandardMaterial({ color: 0x8d96a8, roughness: 0.8 });
    const body = new Mesh(new SphereGeometry(0.8, 12, 10), feathers);
    body.scale.z = 1.4;
    group.add(body);
    const head = new Mesh(
      new SphereGeometry(0.5, 12, 10),
      new MeshStandardMaterial({ color: 0x6f7a8e }),
    );
    head.position.set(0, 0.5, 1);
    group.add(head);
    const beak = new Mesh(
      new ConeGeometry(0.15, 0.45, 6),
      new MeshStandardMaterial({ color: 0xf2a93b }),
    );
    beak.rotation.x = Math.PI / 2;
    beak.position.set(0, 0.45, 1.55);
    group.add(beak);
    for (const side of [-1, 1]) {
      const wing = new Mesh(new BoxGeometry(1.6, 0.12, 0.9), feathers);
      wing.position.set(side * 1.1, 0.2, 0);
      wing.name = "wing";
      group.add(wing);
    }
  }
  for (const child of group.children) child.castShadow = true;
  return group;
}

export function createGatorModel(): Group {
  const group = new Group();
  const skin = new MeshStandardMaterial({ color: 0x3f9b4a, roughness: 0.7 });
  const jaw = new Group();
  const top = new Mesh(new RoundedBoxGeometry(2.4, 1, 4.5, 2, 0.3), skin);
  top.position.set(0, 0.5, 1.5);
  jaw.add(top);
  for (const side of [-0.7, 0.7]) {
    const eye = new Mesh(
      new SphereGeometry(0.35, 10, 8),
      new MeshStandardMaterial({ color: 0xffff88, emissive: 0x666600 }),
    );
    eye.position.set(side, 1.1, 0);
    jaw.add(eye);
  }
  jaw.name = "jaw";
  group.add(jaw);
  const bottom = new Mesh(
    new RoundedBoxGeometry(2.4, 0.8, 4.5, 2, 0.3),
    new MeshStandardMaterial({ color: 0x357f3e }),
  );
  bottom.position.set(0, -0.4, 1.5);
  group.add(bottom);
  group.visible = false;
  return group;
}
