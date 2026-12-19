import type { KartControls } from "./kart-physics";

import { createSeededRandom, randomBetween, type RandomSource } from "./seeded-random";
import { routePointAt, routeSegmentAt, type TrackProgress } from "./track";

export interface KartView {
  readonly x: number;
  readonly z: number;
  readonly heading: number;
  readonly forwardSpeed: number;
  readonly progress: TrackProgress;
  readonly spinTime: number;
  readonly drifting: boolean;
}

export interface HazardView {
  readonly x: number;
  readonly z: number;
}

function wrap(angle: number): number {
  let wrapped = angle;
  while (wrapped > Math.PI) wrapped -= Math.PI * 2;
  while (wrapped < -Math.PI) wrapped += Math.PI * 2;
  return wrapped;
}

export class KartBrain {
  private readonly random: RandomSource;
  private laneOffset: number;
  private laneTimer = 0;
  private stuckTime = 0;
  readonly skill: number;
  itemDelay: number;

  constructor(seed: number) {
    this.random = createSeededRandom(seed);
    this.laneOffset = randomBetween(this.random, -6, 6);
    this.skill = randomBetween(this.random, 0.9, 0.97);
    this.itemDelay = randomBetween(this.random, 1, 4);
  }

  get stuck(): boolean {
    return this.stuckTime > 1.6;
  }

  clearStuck(): void {
    this.stuckTime = 0;
  }

  think(
    kart: KartView,
    hazards: readonly HazardView[],
    deltaTime: number,
    racing: boolean,
  ): KartControls {
    this.laneTimer -= deltaTime;
    if (this.laneTimer <= 0) {
      this.laneTimer = randomBetween(this.random, 2, 5);
      this.laneOffset = randomBetween(this.random, -7, 7);
    }
    const speed = kart.forwardSpeed;
    const lookahead = 16 + Math.max(0, speed) * 0.4;
    const target = routePointAt(kart.progress.distance + lookahead);
    const sideX = -target.directionZ;
    const sideZ = target.directionX;
    const offset = Math.max(-target.halfWidth + 4, Math.min(target.halfWidth - 4, this.laneOffset));
    let targetX = target.x + sideX * offset;
    let targetZ = target.z + sideZ * offset;
    for (const hazard of hazards) {
      if (Math.hypot(hazard.x - targetX, hazard.z - targetZ) < 5) {
        const dodge = this.laneOffset > 0 ? -7 : 7;
        targetX += sideX * dodge;
        targetZ += sideZ * dodge;
      }
    }
    const difference = wrap(Math.atan2(targetX - kart.x, targetZ - kart.z) - kart.heading);
    if (racing && speed < 4 && kart.spinTime <= 0) this.stuckTime += deltaTime;
    else this.stuckTime = 0;
    const current = routeSegmentAt(kart.progress.segmentIndex);
    const next = routeSegmentAt(kart.progress.segmentIndex + 1);
    const remaining = current.startDistance + current.length - kart.progress.distance;
    const turn = current.directionX * next.directionZ - current.directionZ * next.directionX;
    const cornerAhead = remaining < 38 && Math.abs(turn) > 0.5;
    const wantsDrift =
      (cornerAhead && speed > 34) || (kart.drifting && Math.abs(difference) > 0.22);
    const steer = Math.max(-1, Math.min(1, -difference * 2.6));
    return {
      steer: kart.drifting ? Math.sign(steer) * Math.max(0.4, Math.abs(steer)) : steer,
      throttle: Math.abs(difference) > 0.6 && speed > 42 ? 0.3 : 1,
      brake: Math.abs(difference) > 1.1 && speed > 30,
      drift: wantsDrift,
    };
  }
}
