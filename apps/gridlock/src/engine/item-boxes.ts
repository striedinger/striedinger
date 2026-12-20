import {
  AdditiveBlending,
  CylinderGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  type Texture,
} from "three";

import type { ReadonlyValue } from "../lib/values";
import type { CityMap } from "../map/city-map";
import type { SceneTarget } from "./scene-target";

import { createGlowTexture } from "./city-textures";
import { boxSlots, itemBoxSpawnAt, type ItemBoxSpawn } from "./item-box-spawns";

const boxViewRange = 360;

interface ItemBox {
  readonly slot: number;
  readonly group: Group;
  spawn: ItemBoxSpawn;
  age: number;
}

const popSeconds = 0.4;
const hoverHeight = 1.1;

function itemBoxKey(slot: number, generation: number): string {
  return `${slot}:${generation}`;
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

export class ItemBoxField {
  private readonly boxes: readonly ItemBox[];
  private readonly taken = new Set<string>();
  private readonly map: CityMap;

  constructor(scene: SceneTarget, map: CityMap, worldSeconds: number) {
    this.map = map;
    const glow = createGlowTexture();
    const boxes: ItemBox[] = [];
    for (let slot = 0; slot < boxSlots; slot += 1) {
      const group = createApple(glow);
      const spawn = itemBoxSpawnAt(map, slot, worldSeconds);
      group.position.set(spawn.x, hoverHeight, spawn.z);
      scene.add(group);
      boxes.push({ slot, group, spawn, age: popSeconds });
    }
    this.boxes = boxes;
  }

  get available(): readonly ItemBoxSpawn[] {
    const spawns: ItemBoxSpawn[] = [];
    for (const box of this.boxes) if (this.isReady(box)) spawns.push(box.spawn);
    return spawns;
  }

  take(slot: number, generation: number): boolean {
    const key = itemBoxKey(slot, generation);
    if (this.taken.has(key)) return false;
    this.taken.add(key);
    return true;
  }

  update(
    worldSeconds: number,
    deltaTime: number,
    time: number,
    viewX: number,
    viewZ: number,
  ): void {
    for (const box of this.boxes) {
      const spawn = itemBoxSpawnAt(this.map, box.slot, worldSeconds);
      if (spawn.generation !== box.spawn.generation) {
        this.taken.delete(itemBoxKey(box.slot, box.spawn.generation - 1));
        box.spawn = spawn;
        box.age = 0;
      }
      box.age += deltaTime;
      const available = !this.taken.has(itemBoxKey(box.slot, spawn.generation));
      const scale = available ? Math.min(1, box.age / popSeconds) : 0;
      box.group.visible = scale > 0 && Math.hypot(spawn.x - viewX, spawn.z - viewZ) < boxViewRange;
      box.group.scale.setScalar(scale * 0.65);
      box.group.rotation.y += deltaTime * 2;
      box.group.position.set(spawn.x, hoverHeight + Math.sin(time * 3 + spawn.x) * 0.25, spawn.z);
    }
  }

  private isReady<Box extends ItemBox>(box: ReadonlyValue<Box>): boolean {
    return (
      box.age >= popSeconds * 0.5 && !this.taken.has(itemBoxKey(box.slot, box.spawn.generation))
    );
  }
}
