import type { CityMap, RoadSpot } from "../map/city-map";
import type { KartControls } from "./kart-physics";

import { RoadRoute } from "../map/road-route";
import { createSeededRandom, randomBetween, type RandomSource } from "./seeded-random";

export interface KartView {
  readonly x: number;
  readonly z: number;
  readonly heading: number;
  readonly forwardSpeed: number;
  readonly yawRate: number;
  readonly spinTime: number;
  readonly drifting: boolean;
  readonly controllable: boolean;
}

export interface HazardView {
  readonly x: number;
  readonly z: number;
}

const thinkInterval = 1 / 30;

function wrap(angle: number): number {
  let wrapped = angle;
  while (wrapped > Math.PI) wrapped -= Math.PI * 2;
  while (wrapped < -Math.PI) wrapped += Math.PI * 2;
  return wrapped;
}

export class KartBrain {
  private readonly random: RandomSource;
  private readonly map: CityMap;
  private readonly route: RoadRoute;
  private laneShift: number;
  private laneTimer = 0;
  private stuckTime = 0;
  private reverseTime = 0;
  private rescues = 0;
  private thinkTime = 0;
  private controls: KartControls = { steer: 0, throttle: 0, brake: false, drift: false };
  readonly skill: number;
  itemDelay: number;

  constructor(seed: number, map: CityMap, spot: RoadSpot) {
    this.random = createSeededRandom(seed);
    this.map = map;
    this.route = new RoadRoute(map, this.random, spot);
    this.laneShift = randomBetween(this.random, -0.2, 0.2);
    this.skill = randomBetween(this.random, 0.86, 0.96);
    this.itemDelay = randomBetween(this.random, 1, 4);
  }

  get stuck(): boolean {
    return this.rescues >= 3;
  }

  respawnSpot(): RoadSpot {
    const sample = this.route.ahead(8);
    return this.map.nearestRoad(sample.x, sample.z);
  }

  relocate(spot: RoadSpot): void {
    this.route.reset(spot);
    this.stuckTime = 0;
    this.reverseTime = 0;
    this.rescues = 0;
  }

  think(kart: KartView, hazards: readonly HazardView[], deltaTime: number): KartControls {
    this.thinkTime -= deltaTime;
    if (this.thinkTime > 0) return this.controls;
    this.thinkTime = thinkInterval;
    this.controls = this.decide(kart, hazards, thinkInterval);
    return this.controls;
  }

  private decide(kart: KartView, hazards: readonly HazardView[], deltaTime: number): KartControls {
    const offRoad = this.route.track(kart.x, kart.z);
    if (offRoad > 40) this.route.reset(this.map.nearestRoad(kart.x, kart.z));
    this.laneTimer -= deltaTime;
    if (this.laneTimer <= 0) {
      this.laneTimer = randomBetween(this.random, 3, 7);
      this.laneShift = randomBetween(this.random, -0.2, 0.2);
    }
    const speed = kart.forwardSpeed;
    if (speed > 12) this.rescues = 0;
    if (kart.controllable && this.reverseTime <= 0 && Math.abs(speed) < 3) {
      this.stuckTime += deltaTime;
    } else {
      this.stuckTime = Math.max(0, this.stuckTime - deltaTime);
    }
    if (this.stuckTime > 1) {
      this.stuckTime = 0;
      this.rescues += 1;
      this.reverseTime = 1.1;
    }
    const lookahead = 7 + Math.max(0, speed) * 0.28;
    const target = this.route.ahead(lookahead);
    const half = this.route.halfWidth;
    const lane = (this.route.twoWay ? 0.45 : 0) + this.laneShift;
    const offset = Math.max(-half + 2.5, Math.min(half - 2.5, lane * half));
    let targetX = target.x - target.directionZ * offset;
    let targetZ = target.z + target.directionX * offset;
    for (const hazard of hazards) {
      if (Math.hypot(hazard.x - targetX, hazard.z - targetZ) < 5) {
        const dodge = offset > 0 ? -5 : 5;
        targetX -= target.directionZ * dodge;
        targetZ += target.directionX * dodge;
      }
    }
    const difference = wrap(Math.atan2(targetX - kart.x, targetZ - kart.z) - kart.heading);
    if (this.reverseTime > 0) {
      this.reverseTime -= deltaTime;
      return { steer: Math.sign(difference) || 1, throttle: 0, brake: true, drift: false };
    }
    const turn = Math.abs(this.route.turnAhead);
    const cornerSpeed = turn > 2.4 ? 7 : turn > 1.2 ? 14 : turn > 0.5 ? 20 : turn > 0.25 ? 32 : 99;
    const brakingRoom = Math.max(0, this.route.remaining - 3);
    const reach = 8 + Math.max(0, speed) * 0.5;
    let avoid = 0;
    let clearAhead = reach;
    for (const side of [-1, 0, 1]) {
      const angle = kart.heading + side * 0.42;
      const hit = this.map.obstacleRaycast(kart.x, kart.z, Math.sin(angle), Math.cos(angle), reach);
      if (side === 0) clearAhead = hit;
      else avoid += side * (1 - hit / reach);
    }
    const wanted = Math.min(
      50 * this.skill,
      Math.sqrt(cornerSpeed * cornerSpeed + 2 * 30 * brakingRoom),
      Math.sqrt(2 * 45 * Math.max(0, clearAhead - 3)) + 4,
      16 + 34 * Math.max(0, 1 - Math.abs(difference) / 0.6),
    );
    const steer = Math.max(-1, Math.min(1, -difference * 2 - kart.yawRate * 0.35 + avoid * 1.6));
    return {
      steer: kart.drifting ? Math.sign(steer) * Math.max(0.4, Math.abs(steer)) : steer,
      throttle: speed < wanted ? 1 : 0,
      brake: speed > wanted + 3,
      drift: kart.drifting && Math.abs(difference) > 0.2,
    };
  }
}
