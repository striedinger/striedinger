import {
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

import type { CityMap } from "../map/city-map";
import type { ProjectileKind } from "./items";
import type { SceneTarget } from "./scene-target";

import { RoadRoute } from "../map/road-route";
import { createSeededRandom } from "./seeded-random";
import { bakeParts, createToonMaterial, PartList } from "./toon-parts";

export interface TrafficCab {
  readonly route: RoadRoute;
  readonly group: Group;
  readonly cruise: number;
  readonly lane: number;
  speed: number;
  x: number;
  z: number;
  headingX: number;
  headingZ: number;
}

export interface TrafficObstacle {
  readonly x: number;
  readonly z: number;
}

const cabLength = 5.8;
const cabViewRange = 380;

function createCabTemplate(): Group {
  const template = new Group();
  const parts = new PartList();
  const yellow = 0xffc61a;
  const glass = 0x26313f;
  const dark = 0x1d1e22;
  const chrome = 0xc9ced6;
  parts.add(new RoundedBoxGeometry(5.8, 1.15, 2.5, 3, 0.32), yellow, [0, 1.0, 0]);
  parts.add(new RoundedBoxGeometry(3.1, 1.0, 2.2, 3, 0.3), yellow, [-0.35, 1.95, 0]);
  for (const side of [-1, 1]) {
    parts.addDetail(new BoxGeometry(2.6, 0.62, 0.05), glass, [-0.35, 2.02, side * 1.11]);
    for (let square = 0; square < 12; square += 1) {
      parts.addDetail(new BoxGeometry(0.22, 0.11, 0.04), square % 2 === 0 ? dark : 0xffffff, [
        -1.3 + square * 0.22,
        1.32 + (square % 2) * 0.11,
        side * 1.26,
      ]);
    }
    parts.add(
      new CylinderGeometry(0.52, 0.52, 0.42, 16),
      dark,
      [-1.85, 0.52, side * 1.12],
      [Math.PI / 2, 0, 0],
    );
    parts.add(
      new CylinderGeometry(0.52, 0.52, 0.42, 16),
      dark,
      [1.85, 0.52, side * 1.12],
      [Math.PI / 2, 0, 0],
    );
    parts.addDetail(
      new SphereGeometry(0.2, 10, 8),
      0xfff4c2,
      [2.88, 1.08, side * 0.82],
      [0, 0, 0],
      [0.4, 1, 1],
    );
    parts.addDetail(
      new SphereGeometry(0.16, 10, 8),
      0xff3b30,
      [-2.88, 1.08, side * 0.9],
      [0, 0, 0],
      [0.4, 1, 1],
    );
  }
  parts.addDetail(new BoxGeometry(0.05, 0.62, 1.9), glass, [1.18, 2.02, 0]);
  parts.addDetail(new BoxGeometry(0.05, 0.62, 1.9), glass, [-1.88, 2.02, 0]);
  parts.add(new RoundedBoxGeometry(0.35, 0.3, 2.6, 2, 0.1), chrome, [2.95, 0.65, 0]);
  parts.add(new RoundedBoxGeometry(0.35, 0.3, 2.6, 2, 0.1), chrome, [-2.95, 0.65, 0]);
  parts.add(new RoundedBoxGeometry(1.0, 0.42, 0.55, 2, 0.08), 0xfff3b0, [-0.35, 2.68, 0]);
  bakeParts(template, parts, createToonMaterial());
  return template;
}

export class TrafficFleet {
  readonly cabs: readonly TrafficCab[];

  constructor(scene: SceneTarget, map: CityMap, count: number) {
    const template = createCabTemplate();
    const random = createSeededRandom(7);
    const cabs: TrafficCab[] = [];
    for (let index = 0; index < count; index += 1) {
      const spot = map.randomRoadSpot(random, 0);
      const group = template.clone();
      scene.add(group);
      cabs.push({
        route: new RoadRoute(map, random, spot),
        group,
        cruise: 13 + random() * 9,
        lane: random() * 2 - 1,
        speed: 0,
        x: spot.x,
        z: spot.z,
        headingX: Math.sin(spot.heading),
        headingZ: Math.cos(spot.heading),
      });
    }
    this.cabs = cabs;
  }

  update(
    deltaTime: number,
    obstacles: readonly TrafficObstacle[],
    viewX: number,
    viewZ: number,
  ): void {
    for (const cab of this.cabs) {
      const blocked = obstacles.some(function isAhead(obstacle) {
        const deltaX = obstacle.x - cab.x;
        const deltaZ = obstacle.z - cab.z;
        const along = deltaX * cab.headingX + deltaZ * cab.headingZ;
        const across = Math.abs(deltaX * cab.headingZ - deltaZ * cab.headingX);
        return along > 0 && along < 11 && across < 2.6;
      });
      const turn = Math.abs(cab.route.turnAhead);
      const slowForTurn = turn > 0.5 && cab.route.remaining < 18;
      const wanted = blocked ? 0 : slowForTurn ? Math.min(cab.cruise, 8) : cab.cruise;
      const rate = wanted < cab.speed ? 22 : 6;
      cab.speed += Math.max(-rate * deltaTime, Math.min(rate * deltaTime, wanted - cab.speed));
      cab.route.advance(cab.speed * deltaTime);
      const half = cab.route.halfWidth;
      const lane = cab.route.twoWay ? half * 0.5 : cab.lane * Math.max(0, half - 3);
      const ahead = cab.route.ahead(cabLength * 0.5);
      const goalX = ahead.x - ahead.directionZ * lane - ahead.directionX * cabLength * 0.5;
      const goalZ = ahead.z + ahead.directionX * lane - ahead.directionZ * cabLength * 0.5;
      const jump = Math.hypot(goalX - cab.x, goalZ - cab.z) > 20;
      const blend = jump ? 1 : 1 - Math.exp(-deltaTime * 6);
      cab.x += (goalX - cab.x) * blend;
      cab.z += (goalZ - cab.z) * blend;
      const headingBlend = jump ? 1 : 1 - Math.exp(-deltaTime * 5);
      cab.headingX += (ahead.directionX - cab.headingX) * headingBlend;
      cab.headingZ += (ahead.directionZ - cab.headingZ) * headingBlend;
      const length = Math.hypot(cab.headingX, cab.headingZ) || 1;
      cab.headingX /= length;
      cab.headingZ /= length;
      cab.group.visible = Math.hypot(cab.x - viewX, cab.z - viewZ) < cabViewRange;
      cab.group.position.set(cab.x, 0.09, cab.z);
      cab.group.rotation.y = Math.atan2(-cab.headingZ, cab.headingX);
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
  group.scale.setScalar(0.62);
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
