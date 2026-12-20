import type { CityMap } from "../map/city-map";

import { createSeededRandom } from "./seeded-random";

export const boxSlots = 90;
const boxLifetime = 45;

export interface ItemBoxSpawn {
  readonly slot: number;
  readonly generation: number;
  readonly x: number;
  readonly z: number;
}

function mixSeed(slot: number, generation: number): number {
  let hash = Math.imul(slot + 1, 0x9e_37_79_b1) ^ Math.imul(Math.trunc(generation), 0x85_eb_ca_6b);
  hash = Math.imul(hash ^ (hash >>> 15), 0x2c_1b_3c_6d);
  hash = Math.imul(hash ^ (hash >>> 12), 0x29_7a_2d_39);
  return ((hash ^ (hash >>> 15)) >>> 0) % 2_147_483_646;
}

export function itemBoxSpawnAt(map: CityMap, slot: number, worldSeconds: number): ItemBoxSpawn {
  const generation = Math.floor(worldSeconds / boxLifetime + slot / boxSlots);
  const spot = map.randomRoadSpot(createSeededRandom(mixSeed(slot, generation) + 1), 0.6);
  return { slot, generation, x: spot.x, z: spot.z };
}
