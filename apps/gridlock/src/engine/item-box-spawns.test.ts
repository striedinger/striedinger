import { describe, expect, it } from "vitest";

import { loadCityMap } from "../map/city-map";
import mapUrl from "../map/midtown.bin?inline";
import { boxSlots, itemBoxSpawnAt } from "./item-box-spawns";

const startOfDay = 1_766_102_400;
const map = await loadCityMap(mapUrl);

describe("item boxes", function () {
  it("places every box on a real street, the same way for every player", function () {
    for (let slot = 0; slot < boxSlots; slot += 1) {
      const spawn = itemBoxSpawnAt(map, slot, startOfDay + slot * 3.7);

      expect(map.surfaceAt(spawn.x, spawn.z)).toBe("road");
      expect(itemBoxSpawnAt(map, slot, startOfDay + slot * 3.7)).toEqual(spawn);
    }
  });

  it("moves each box to a new street once its time is up", function () {
    const first = itemBoxSpawnAt(map, 5, startOfDay);
    const later = itemBoxSpawnAt(map, 5, startOfDay + 45);

    expect(later.generation).toBe(first.generation + 1);
    expect(Math.hypot(later.x - first.x, later.z - first.z)).toBeGreaterThan(1);
  });
});
