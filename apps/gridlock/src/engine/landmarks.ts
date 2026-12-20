import {
  ConeGeometry,
  CylinderGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  SphereGeometry,
  type BufferGeometry,
  type Material,
} from "three";

import type { ReadonlyValue } from "../lib/values";
import type { CityMap } from "../map/city-map";
import type { MapLandmark } from "../map/map-format";
import type { SceneTarget } from "./scene-target";

interface Tier {
  readonly radius: number;
  readonly top: number;
  readonly share: number;
}

const empireTiers: readonly Tier[] = [
  { radius: 9, top: 7, share: 0.14 },
  { radius: 6.5, top: 5, share: 0.12 },
  { radius: 4.2, top: 3, share: 0.16 },
  { radius: 2.2, top: 1.4, share: 0.1 },
];

const chryslerTiers: readonly Tier[] = [
  { radius: 13, top: 10.5, share: 0.13 },
  { radius: 10.5, top: 8.2, share: 0.12 },
  { radius: 8.2, top: 6, share: 0.12 },
  { radius: 6, top: 4, share: 0.11 },
  { radius: 4, top: 2.2, share: 0.1 },
];

function roofBelow(map: CityMap, landmark: MapLandmark): number {
  let roof = 0;
  for (const building of map.data.buildings) {
    if (!building.solid && !building.visible) continue;
    if (building.height >= landmark.height - 25) continue;
    const { outline } = building;
    let centerX = 0;
    let centerZ = 0;
    for (let index = 0; index < outline.length; index += 2) {
      centerX += (outline[index] ?? 0) / (outline.length / 2);
      centerZ += (outline[index + 1] ?? 0) / (outline.length / 2);
    }
    if (Math.hypot(centerX - landmark.x, centerZ - landmark.z) > 35) continue;
    roof = Math.max(roof, building.height);
  }
  return roof > 0 ? roof : landmark.height * 0.82;
}

function place<Geometry extends BufferGeometry, Surface extends Material>(
  scene: SceneTarget,
  geometry: ReadonlyValue<Geometry>,
  material: ReadonlyValue<Surface>,
  x: number,
  y: number,
  z: number,
): void {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.castShadow = true;
  scene.add(mesh);
}

function addSpire<Surface extends Material>(
  scene: SceneTarget,
  landmark: MapLandmark,
  roof: number,
  tiers: readonly Tier[],
  material: ReadonlyValue<Surface>,
): void {
  const span = landmark.height - roof;
  let bottom = roof;
  for (const tier of tiers) {
    const height = span * tier.share;
    const geometry = new CylinderGeometry(tier.top, tier.radius, height, 4, 1);
    geometry.rotateY(Math.PI / 4);
    place(scene, geometry, material, landmark.x, bottom + height / 2, landmark.z);
    bottom += height;
  }
  const needle = landmark.height - bottom;
  place(
    scene,
    new ConeGeometry(tiers.at(-1)?.top ?? 1, needle, 8),
    material,
    landmark.x,
    bottom + needle / 2,
    landmark.z,
  );
  place(
    scene,
    new SphereGeometry(0.9, 10, 8),
    new MeshBasicMaterial({ color: 0xff3b30, toneMapped: false }),
    landmark.x,
    landmark.height,
    landmark.z,
  );
}

export function addLandmarkSpires(scene: SceneTarget, map: CityMap): void {
  for (const landmark of map.data.landmarks) {
    const roof = roofBelow(map, landmark);
    if (landmark.kind === "empire-state") {
      addSpire(
        scene,
        landmark,
        roof,
        empireTiers,
        new MeshLambertMaterial({ color: 0xd9d2c3, emissive: 0x3a2f20 }),
      );
    } else {
      addSpire(
        scene,
        landmark,
        roof,
        chryslerTiers,
        new MeshLambertMaterial({ color: 0xdfe6ee, emissive: 0x4a4436 }),
      );
    }
  }
}
