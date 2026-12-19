import type { Racer } from "./characters";

import {
  advanceProgress,
  createProgress,
  findWallContact,
  groundHeightAt,
  totalProgress,
  type TrackProgress,
} from "./track";

export const baseTopSpeed = 62;
export const kartRadius = 1.7;
const gravity = 32;
const boostFactor = 1.4;
const turboDurations = [0, 0.5, 0.9, 1.35] as const;
const turboThresholds = [0.8, 1.7, 2.6] as const;

export interface KartControls {
  readonly steer: number;
  readonly throttle: number;
  readonly brake: boolean;
  readonly drift: boolean;
}

export const idleControls: KartControls = { steer: 0, throttle: 0, brake: false, drift: false };

export interface KartStepEvents {
  readonly wallImpact: number;
  readonly landingSpeed: number;
  readonly turboTier: number;
  readonly trickLanded: boolean;
  readonly hopped: boolean;
}

function wrapAngle(angle: number): number {
  let wrapped = angle;
  while (wrapped > Math.PI) wrapped -= Math.PI * 2;
  while (wrapped < -Math.PI) wrapped += Math.PI * 2;
  return wrapped;
}

export function chargeTier(charge: number): number {
  if (charge >= turboThresholds[2]) return 3;
  if (charge >= turboThresholds[1]) return 2;
  if (charge >= turboThresholds[0]) return 1;
  return 0;
}

export class KartBody {
  x: number;
  z: number;
  y = 0;
  velocityX = 0;
  velocityZ = 0;
  velocityY = 0;
  heading: number;
  grounded = true;
  airborneTime = 0;
  drifting = false;
  driftDirection = 0;
  driftCharge = 0;
  boostTime = 0;
  starTime = 0;
  shrinkTime = 0;
  spinTime = 0;
  spinAngle = 0;
  speedScale = 1;
  trickPending = false;
  launchedFromRamp = false;
  steer = 0;
  progress: TrackProgress;
  readonly racer: Racer;

  constructor(racer: Racer, x: number, z: number, heading: number) {
    this.racer = racer;
    this.x = x;
    this.z = z;
    this.heading = heading;
    this.progress = createProgress(x, z);
  }

  get forwardSpeed(): number {
    return this.velocityX * Math.sin(this.heading) + this.velocityZ * Math.cos(this.heading);
  }

  get lateralSpeed(): number {
    return -this.velocityX * Math.cos(this.heading) + this.velocityZ * Math.sin(this.heading);
  }

  get totalProgress(): number {
    return totalProgress(this.progress);
  }

  get topSpeed(): number {
    return (
      baseTopSpeed *
      this.racer.topSpeed *
      this.speedScale *
      (this.starTime > 0 ? 1.12 : 1) *
      (this.shrinkTime > 0 ? 0.72 : 1)
    );
  }

  placeAt(x: number, z: number, heading: number): void {
    this.x = x;
    this.z = z;
    this.y = 0;
    this.heading = heading;
    this.velocityX = 0;
    this.velocityZ = 0;
    this.velocityY = 0;
    this.grounded = true;
    this.drifting = false;
    this.driftCharge = 0;
    this.boostTime = 0;
    this.spinTime = 0;
    this.starTime = 0;
    this.shrinkTime = 0;
    this.progress = createProgress(x, z);
  }

  hit(duration: number): boolean {
    if (this.starTime > 0 || this.spinTime > 0) return false;
    this.spinTime = duration;
    this.drifting = false;
    this.driftCharge = 0;
    this.boostTime = 0;
    return true;
  }

  boost(duration: number): void {
    this.boostTime = Math.max(this.boostTime, duration);
  }

  push(impulseX: number, impulseZ: number): void {
    this.velocityX += impulseX / this.racer.weight;
    this.velocityZ += impulseZ / this.racer.weight;
  }

  step(controls: KartControls, deltaTime: number): KartStepEvents {
    const active = this.spinTime > 0 ? idleControls : controls;
    this.tickTimers(deltaTime);
    this.steer += (active.steer - this.steer) * Math.min(1, deltaTime * 12);
    const wasDrifting = this.drifting;
    const turboTier = this.updateDrift(active);
    const hopped = !wasDrifting && this.drifting;
    this.rotate(active, deltaTime);
    this.applyEngine(active, deltaTime);
    this.x += this.velocityX * deltaTime;
    this.z += this.velocityZ * deltaTime;
    const landing = this.updateVertical(active, deltaTime);
    const wallImpact = this.resolveWalls(deltaTime);
    this.progress = advanceProgress(this.progress, this.x, this.z);
    return {
      wallImpact,
      landingSpeed: landing.speed,
      turboTier,
      trickLanded: landing.trick,
      hopped,
    };
  }

  private tickTimers(deltaTime: number): void {
    if (this.spinTime > 0) {
      this.spinTime = Math.max(0, this.spinTime - deltaTime);
      this.spinAngle += deltaTime * 13;
    } else {
      this.spinAngle = 0;
    }
    this.starTime = Math.max(0, this.starTime - deltaTime);
    this.shrinkTime = Math.max(0, this.shrinkTime - deltaTime);
    this.boostTime = Math.max(0, this.boostTime - deltaTime);
  }

  private updateDrift(controls: KartControls): number {
    const speed = this.forwardSpeed;
    if (
      controls.drift &&
      !this.drifting &&
      this.grounded &&
      Math.abs(controls.steer) > 0.3 &&
      speed > 20
    ) {
      this.drifting = true;
      this.driftDirection = Math.sign(controls.steer);
      this.driftCharge = 0;
      this.velocityY = 5.5;
      this.grounded = false;
      this.launchedFromRamp = false;
      return 0;
    }
    if (controls.drift && !this.grounded && this.launchedFromRamp && this.airborneTime < 0.45) {
      this.trickPending = true;
    }
    if (this.drifting && (!controls.drift || speed < 14)) {
      const tier = chargeTier(this.driftCharge);
      this.drifting = false;
      this.driftCharge = 0;
      if (tier > 0) this.boost(turboDurations[tier] ?? 0);
      return tier;
    }
    return 0;
  }

  private rotate(controls: KartControls, deltaTime: number): void {
    const speed = this.forwardSpeed;
    const speedFactor = Math.min(1, Math.abs(speed) / 12) * (speed < 0 ? -1 : 1);
    let yawRate: number;
    if (this.drifting) {
      const along = controls.steer * this.driftDirection;
      yawRate = this.driftDirection * (1.05 + 0.85 * along) * this.racer.handling;
      this.driftCharge += deltaTime * (0.55 + 0.9 * Math.max(0, along));
    } else {
      yawRate =
        this.steer * 2.15 * this.racer.handling * (1 - (0.35 * Math.abs(speed)) / baseTopSpeed);
    }
    if (!this.grounded && !this.drifting) yawRate *= 0.4;
    this.heading = wrapAngle(this.heading - yawRate * speedFactor * deltaTime);
  }

  private applyEngine(controls: KartControls, deltaTime: number): void {
    const forwardX = Math.sin(this.heading);
    const forwardZ = Math.cos(this.heading);
    const rightX = -forwardZ;
    const rightZ = forwardX;
    let forward = this.velocityX * forwardX + this.velocityZ * forwardZ;
    let lateral = this.velocityX * rightX + this.velocityZ * rightZ;
    const top = this.topSpeed;
    if (this.boostTime > 0 && forward < top * boostFactor) {
      forward = Math.min(top * boostFactor, forward + 95 * deltaTime);
    }
    if (this.grounded) {
      if (controls.throttle > 0 && forward < top) {
        const reverseFactor = forward < 0 ? 3 : 1;
        forward +=
          30 *
          this.racer.acceleration *
          controls.throttle *
          (1 - (0.6 * Math.max(0, forward)) / top) *
          reverseFactor *
          deltaTime;
      } else if (forward > top && this.boostTime <= 0) {
        forward -= (forward - top) * 1.6 * deltaTime;
      }
      if (controls.brake) {
        forward = Math.max(-18, forward - (forward > 0 ? 72 : 24) * deltaTime);
      } else if (controls.throttle <= 0) {
        forward -= forward * 0.7 * deltaTime;
      }
      const grip = this.drifting ? 2.6 : this.spinTime > 0 ? 3 : 11;
      lateral *= Math.exp(-grip * deltaTime);
      if (this.drifting) lateral -= this.driftDirection * Math.abs(forward) * 0.35 * deltaTime;
    } else {
      forward -= forward * 0.05 * deltaTime;
      lateral *= Math.exp(-1.5 * deltaTime);
    }
    this.velocityX = forwardX * forward + rightX * lateral;
    this.velocityZ = forwardZ * forward + rightZ * lateral;
  }

  private updateVertical(
    controls: KartControls,
    deltaTime: number,
  ): { readonly speed: number; readonly trick: boolean } {
    const ground = groundHeightAt(this.x, this.z);
    if (this.grounded) {
      if (ground >= this.y - 0.35) {
        this.velocityY = (ground - this.y) / deltaTime;
        this.launchedFromRamp = ground > 0.2;
        this.y = ground;
        this.airborneTime = 0;
        return { speed: 0, trick: false };
      }
      this.grounded = false;
    }
    this.velocityY -= gravity * deltaTime;
    this.y += this.velocityY * deltaTime;
    this.airborneTime += deltaTime;
    if (this.y > ground) return { speed: 0, trick: false };
    const speed = -this.velocityY;
    const trick = this.trickPending;
    this.y = ground;
    this.velocityY = 0;
    this.grounded = true;
    this.trickPending = false;
    if (trick) this.boost(0.75);
    if (this.drifting && !controls.drift) this.drifting = false;
    return { speed: this.airborneTime > 0.35 ? speed : 0, trick };
  }

  private resolveWalls(deltaTime: number): number {
    const contact = findWallContact(this.x, this.z, kartRadius);
    if (contact === null) return 0;
    this.x -= contact.normalX * contact.depth;
    this.z -= contact.normalZ * contact.depth;
    const into = this.velocityX * contact.normalX + this.velocityZ * contact.normalZ;
    if (into <= 0) return 0;
    this.velocityX -= 1.3 * into * contact.normalX;
    this.velocityZ -= 1.3 * into * contact.normalZ;
    const friction = 1 - 0.25 * Math.min(1, into / 25);
    this.velocityX *= friction;
    this.velocityZ *= friction;
    const facing =
      Math.sin(this.heading) * contact.normalX + Math.cos(this.heading) * contact.normalZ;
    if (facing > 0.2) {
      let tangentX = -contact.normalZ;
      let tangentZ = contact.normalX;
      if (tangentX * Math.sin(this.heading) + tangentZ * Math.cos(this.heading) < 0) {
        tangentX = -tangentX;
        tangentZ = -tangentZ;
      }
      const target = Math.atan2(tangentX, tangentZ);
      this.heading = wrapAngle(
        this.heading + wrapAngle(target - this.heading) * Math.min(1, facing * 8 * deltaTime),
      );
    }
    if (into > 18) this.drifting = false;
    return into;
  }
}
