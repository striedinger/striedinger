import { describe, expect, it } from "vitest";

import { loadCityMap } from "../map/city-map";
import mapUrl from "../map/midtown.bin?inline";
import { racerAt } from "./characters";
import { KartBrain } from "./kart-ai";
import { baseTopSpeed, KartBody, type KartControls } from "./kart-physics";
import { createSeededRandom } from "./seeded-random";

const step = 1 / 120;
const fullThrottle: KartControls = { steer: 0, throttle: 1, brake: false, drift: false };
const map = await loadCityMap(mapUrl);

function kartOnFifthAvenue(): KartBody {
  return new KartBody(racerAt(0), 0, 40, Math.PI);
}

function slamIntoNearestWall(): {
  readonly strongest: number;
  readonly wrecked: boolean;
  readonly deepestPenetration: number;
} {
  const kart = kartOnFifthAvenue();
  let heading = 0;
  let nearest = Infinity;
  for (let angle = 0; angle < Math.PI * 2; angle += 0.02) {
    const reach = map.raycast(kart.x, kart.z, Math.sin(angle), Math.cos(angle), 200);
    if (reach > 15 && reach < nearest) {
      heading = angle;
      nearest = reach;
    }
  }
  kart.placeAt(kart.x, kart.z, heading);
  kart.velocityX = Math.sin(heading) * 50;
  kart.velocityZ = Math.cos(heading) * 50;
  let strongest = 0;
  let wrecked = false;
  let deepestPenetration = 0;
  for (let tick = 0; tick < 120 * 3; tick += 1) {
    const { crash } = kart.step(fullThrottle, step, map);
    strongest = Math.max(strongest, crash?.impact ?? 0);
    wrecked ||= crash?.wrecked === true;
    for (const contact of map.contacts(kart.x, kart.z, 0.8)) {
      deepestPenetration = Math.max(deepestPenetration, contact.depth);
    }
  }
  return { strongest, wrecked, deepestPenetration };
}

function ramStreetLight(): { readonly strongest: number; readonly closest: number } {
  const target = map.furniture.lights.find(function clearRunUp(light) {
    const startX = light.x + light.armX * 9;
    const startZ = light.z + light.armZ * 9;
    const reach = map.obstacleRaycast(startX, startZ, -light.armX, -light.armZ, 12);
    return Math.abs(reach - (9 - 0.28)) < 0.2 && map.contacts(startX, startZ, 1).length === 0;
  });
  if (target === undefined) throw new Error("No street light with a clear run-up");
  const heading = Math.atan2(-target.armX, -target.armZ);
  const kart = new KartBody(
    racerAt(0),
    target.x + target.armX * 9,
    target.z + target.armZ * 9,
    heading,
  );
  kart.velocityX = Math.sin(heading) * 35;
  kart.velocityZ = Math.cos(heading) * 35;
  let strongest = 0;
  let closest = Infinity;
  for (let tick = 0; tick < 120; tick += 1) {
    const { crash } = kart.step(fullThrottle, step, map);
    strongest = Math.max(strongest, crash?.impact ?? 0);
    closest = Math.min(closest, Math.hypot(kart.x - target.x, kart.z - target.z));
  }
  return { strongest, closest };
}

function roamWithBot(
  seed: number,
  seconds: number,
): { readonly travelled: number; readonly roadShare: number; readonly respawns: number } {
  const spot = map.randomRoadSpot(createSeededRandom(seed), 0);
  const kart = new KartBody(racerAt(1), spot.x, spot.z, spot.heading);
  const brain = new KartBrain(42, map, spot);
  let travelled = 0;
  let onRoad = 0;
  let respawns = 0;
  const ticks = Math.round(seconds / step);
  for (let tick = 0; tick < ticks; tick += 1) {
    if (brain.stuck) {
      const next = brain.respawnSpot();
      kart.placeAt(next.x, next.z, next.heading);
      brain.relocate(next);
      respawns += 1;
    }
    kart.step(brain.think(kart, [], step), step, map);
    travelled += Math.hypot(kart.velocityX, kart.velocityZ) * step;
    if (kart.surface === "road") onRoad += 1;
  }
  return { travelled, roadShare: onRoad / ticks, respawns };
}

describe("kart physics", function () {
  it("accelerates toward top speed up Fifth Avenue", function () {
    const kart = kartOnFifthAvenue();
    for (let tick = 0; tick < 120 * 4; tick += 1) {
      expect(kart.step(fullThrottle, step, map).crash).toBeNull();
    }

    expect(kart.forwardSpeed).toBeGreaterThan(baseTopSpeed * 0.75);
    expect(kart.forwardSpeed).toBeLessThanOrEqual(kart.topSpeed + 0.5);
  });

  it("coasts to a stop without the gas", function () {
    const kart = kartOnFifthAvenue();
    for (let tick = 0; tick < 120 * 2; tick += 1) kart.step(fullThrottle, step, map);
    for (let tick = 0; tick < 120 * 6; tick += 1) {
      kart.step({ steer: 0, throttle: 0, brake: false, drift: false }, step, map);
    }

    expect(Math.abs(kart.forwardSpeed)).toBeLessThan(1);
  });

  it("rewards a long drift with a mini-turbo", function () {
    const kart = kartOnFifthAvenue();
    for (let tick = 0; tick < 120 * 2; tick += 1) kart.step(fullThrottle, step, map);
    for (let tick = 0; tick < 105; tick += 1) {
      kart.step({ steer: 0.5, throttle: 1, brake: false, drift: true }, step, map);
    }
    const { turboTier } = kart.step(fullThrottle, step, map);

    expect(turboTier).toBeGreaterThan(0);
    expect(kart.boostTime).toBeGreaterThan(0);
  });

  it("wrecks a kart that slams into a building without letting it inside", function () {
    const result = slamIntoNearestWall();

    expect(result.deepestPenetration).toBe(0);
    expect(result.strongest).toBeGreaterThan(30);
    expect(result.wrecked).toBe(true);
  });

  it("crashes into a street light instead of driving through it", () => {
    const { strongest, closest } = ramStreetLight();
    expect(strongest).toBeGreaterThan(16);
    expect(closest).toBeGreaterThan(0.95);
  });

  it("lets a computer driver roam Midtown's streets", function () {
    const result = roamWithBot(942_568, 90);

    expect(result.travelled).toBeGreaterThan(2000);
    expect(result.roadShare).toBeGreaterThan(0.9);
    expect(result.respawns).toBeLessThanOrEqual(2);
  });
});
