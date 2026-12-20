import { Box3, Sphere, type Object3D } from "three";

import type { ReadonlyValue } from "../lib/values";
import type { SceneTarget } from "./scene-target";

interface DetailEntry {
  readonly object: Object3D;
  readonly x: number;
  readonly z: number;
  readonly radius: number;
}

export class DetailLayer implements SceneTarget {
  private readonly scene: SceneTarget;
  private readonly entries: DetailEntry[] = [];

  constructor(scene: SceneTarget) {
    this.scene = scene;
  }

  add<Item extends Object3D>(...objects: readonly ReadonlyValue<Item>[]): void {
    this.scene.add(...objects);
    for (const object of objects) {
      const sphere = new Box3().setFromObject(object).getBoundingSphere(new Sphere());
      this.entries.push({ object, x: sphere.center.x, z: sphere.center.z, radius: sphere.radius });
    }
  }

  remove<Item extends Object3D>(...objects: readonly ReadonlyValue<Item>[]): void {
    this.scene.remove(...objects);
  }

  update(x: number, z: number, range: number): void {
    for (const entry of this.entries) {
      entry.object.visible = Math.hypot(entry.x - x, entry.z - z) - entry.radius < range;
    }
  }
}
