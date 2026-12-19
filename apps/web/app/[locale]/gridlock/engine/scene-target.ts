import type { Object3D } from "three";

import type { ReadonlyValue } from "../../../../lib/values";

export interface SceneTarget {
  add<Item extends Object3D>(...objects: readonly ReadonlyValue<Item>[]): unknown;
  remove<Item extends Object3D>(...objects: readonly ReadonlyValue<Item>[]): unknown;
}

export interface Collector<Item> {
  push(...items: readonly Item[]): number;
}
