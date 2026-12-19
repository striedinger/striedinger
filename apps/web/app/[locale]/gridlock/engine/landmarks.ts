import {
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  type BufferGeometry,
  type Material,
} from "three";

import type { ReadonlyValue } from "../../../../lib/values";
import type { FacadeStyle } from "./city-textures";
import type { SceneTarget } from "./scene-target";

import { rectangle, type Point2 } from "./geometry-builder";
import { parkSouthZ } from "./track";

type AddPrism = (
  style: FacadeStyle,
  footprint: readonly Point2[],
  bottom: number,
  top: number,
  color: string,
) => void;

function place<Geometry extends BufferGeometry, Surface extends Material>(
  scene: SceneTarget,
  geometry: ReadonlyValue<Geometry>,
  material: ReadonlyValue<Surface>,
  position: readonly [number, number, number],
  rotationY = 0,
): Mesh {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(position[0], position[1], position[2]);
  mesh.rotation.y = rotationY;
  mesh.castShadow = true;
  scene.add(mesh);
  return mesh;
}

function addEmpireState(scene: SceneTarget, addPrism: AddPrism): void {
  const color = "#d8cdb8";
  addPrism("stone", rectangle(165, 207, 408, 445), 0, 28, color);
  addPrism("stone", rectangle(170, 202, 412, 441), 28, 125, color);
  addPrism("stone", rectangle(176, 196, 417, 436), 125, 165, color);
  addPrism("stone", rectangle(181, 191, 422, 431), 165, 180, color);
  place(
    scene,
    new CylinderGeometry(3, 4, 10, 8),
    new MeshBasicMaterial({ color: 0xff4fa3 }),
    [186, 185, 426.5],
  );
  place(
    scene,
    new CylinderGeometry(2.2, 3, 8, 8),
    new MeshBasicMaterial({ color: 0x9ad0ff }),
    [186, 194, 426.5],
  );
  place(
    scene,
    new ConeGeometry(1.4, 30, 8),
    new MeshLambertMaterial({ color: 0xdddddd }),
    [186, 213, 426.5],
  );
  place(
    scene,
    new BoxGeometry(0.6, 0.6, 0.6),
    new MeshBasicMaterial({ color: 0xff2020 }),
    [186, 228.5, 426.5],
  );
}

function addChrysler(scene: SceneTarget, addPrism: AddPrism): void {
  addPrism("stone", rectangle(398, 432, -46, -6), 0, 130, "#bcc3cc");
  const steel = new MeshLambertMaterial({ color: 0xdfe3e8, emissive: 0x3a2f1c });
  const lights = new MeshBasicMaterial({ color: 0xfff1c4 });
  const tiers: readonly (readonly [number, number])[] = [
    [13, 12],
    [10.5, 12],
    [8, 12],
    [5.5, 12],
  ];
  tiers.forEach(function addTier([radius, height], index) {
    place(scene, new CylinderGeometry(radius * 0.8, radius, height, 8), steel, [
      415,
      130 + index * height + height / 2,
      -26,
    ]);
    place(scene, new CylinderGeometry(radius * 0.82, radius * 0.82, 0.8, 8), lights, [
      415,
      130 + index * height + height * 0.6,
      -26,
    ]);
  });
  place(scene, new ConeGeometry(3, 40, 8), steel, [415, 198, -26]);
}

function addRockefeller(addPrism: AddPrism): void {
  const color = "#c8b89a";
  addPrism("stone", rectangle(128, 200, -397, -353), 0, 55, color);
  addPrism("stone", rectangle(142, 186, -388, -362), 55, 215, color);
  addPrism("stone", rectangle(150, 178, -384, -366), 215, 232, color);
}

function addMidtownLandmarks(scene: SceneTarget, addPrism: AddPrism): void {
  addPrism("glass", rectangle(306, 356, -148, -108), 0, 200, "#8d9aaa");
  addPrism("stone", rectangle(300, 362, -95, -10), 0, 34, "#e6dcc4");
  place(
    scene,
    new BoxGeometry(14, 10, 1),
    new MeshBasicMaterial({ color: 0xfff2cc }),
    [331, 22, -9.4],
  );
  addPrism("stone", rectangle(176, 207, 12, 88), 0, 16, "#ece6da");
  addPrism("stone", rectangle(172, 176, 30, 70), 0, 12, "#ece6da");
  addPrism("brick", rectangle(16, 54, -745, -705), 0, 26, "#b3624a");
  addPrism("brick", rectangle(54, 70, -745, -728), 0, 60, "#8c4a3a");
  addPrism("stone", rectangle(150, 207, -846, -806), 0, 62, "#efe5cf");
  const copper = new MeshLambertMaterial({ color: 0x5e9e86 });
  place(scene, new BoxGeometry(49, 10, 32), copper, [178.5, 67, -826]);
  for (const [x, z] of [
    [156, -844],
    [201, -844],
    [156, -808],
    [201, -808],
  ] as const) {
    place(scene, new ConeGeometry(4, 10, 4), copper, [x, 77, z], Math.PI / 4);
  }
}

function addCathedral(scene: SceneTarget, addPrism: AddPrism): void {
  const stone = "#d9d6d0";
  addPrism("stone", rectangle(240, 264, -446, -404), 0, 26, stone);
  const spireMaterial = new MeshLambertMaterial({ color: 0xd9d6d0 });
  for (const z of [-438, -412]) {
    addPrism("stone", rectangle(236, 246, z - 5, z + 5), 0, 34, stone);
    place(scene, new ConeGeometry(4.5, 30, 4), spireMaterial, [241, 49, z], Math.PI / 4);
  }
  const roof = place(
    scene,
    new CylinderGeometry(12, 12, 40, 3),
    new MeshLambertMaterial({ color: 0x7a8a8a }),
    [252, 30, -425],
  );
  roof.rotation.set(Math.PI / 2, 0, Math.PI / 2);
  roof.scale.set(0.6, 1, 1);
}

function addParks(scene: SceneTarget): void {
  const grass = new MeshLambertMaterial({ color: 0x5f9e4f });
  const centralPark = new Mesh(new PlaneGeometry(304, 520), grass);
  centralPark.rotation.x = -Math.PI / 2;
  centralPark.position.set(55, 0.24, parkSouthZ - 262);
  centralPark.receiveShadow = true;
  const bryantPark = new Mesh(new PlaneGeometry(46, 74), grass);
  bryantPark.rotation.x = -Math.PI / 2;
  bryantPark.position.set(148, 0.24, 50);
  bryantPark.receiveShadow = true;
  scene.add(centralPark, bryantPark);
  const wall = new Mesh(new BoxGeometry(304, 1.6, 2), new MeshLambertMaterial({ color: 0x9a8f80 }));
  wall.position.set(55, 0.8, parkSouthZ - 2);
  wall.castShadow = true;
  wall.receiveShadow = true;
  scene.add(wall);
}

export function addLandmarks(scene: SceneTarget, addPrism: AddPrism): void {
  addEmpireState(scene, addPrism);
  addChrysler(scene, addPrism);
  addRockefeller(addPrism);
  addMidtownLandmarks(scene, addPrism);
  addCathedral(scene, addPrism);
  addParks(scene);
}
