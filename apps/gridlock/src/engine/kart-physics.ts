import type { CityMap, Surface, WallContact } from "../map/city-map";
import type { Racer } from "./characters";

export const baseTopSpeed = 46;
const kartHalfLength = 0.58;
export const kartHullRadius = 0.78;
const gravity = 32;
const boostFactor = 1.4;
const wheelBase = 1.9;
const inertiaFactor = 1.9;
const turboDurations = [0, 0.5, 0.9, 1.35] as const;
const turboThresholds = [0.8, 1.7, 2.6] as const;
const hardCrashSpeed = 16;
const wreckSpeed = 30;

interface SurfaceGrip {
  readonly grip: number;
  readonly topSpeed: number;
  readonly drag: number;
}

const surfaceGrip: Readonly<Record<Surface, SurfaceGrip>> = {
  road: { grip: 1, topSpeed: 1, drag: 0 },
  sidewalk: { grip: 0.9, topSpeed: 0.88, drag: 0.15 },
  grass: { grip: 0.6, topSpeed: 0.68, drag: 0.6 },
};

export interface KartControls {
  readonly steer: number;
  readonly throttle: number;
  readonly brake: boolean;
  readonly drift: boolean;
}

export const idleControls: KartControls = { steer: 0, throttle: 0, brake: false, drift: false };

export interface CrashEvent {
  readonly impact: number;
  readonly x: number;
  readonly z: number;
  readonly normalX: number;
  readonly normalZ: number;
  readonly wrecked: boolean;
}

export interface KartStepEvents {
  readonly crash: CrashEvent | null;
  readonly landingSpeed: number;
  readonly turboTier: number;
  readonly trickLanded: boolean;
  readonly hopped: boolean;
  readonly curb: boolean;
}

export interface ImpulseResult {
  readonly closing: number;
  readonly impulse: number;
}

export interface ImpulseTarget {
  readonly x: number;
  readonly z: number;
  readonly velocityX: number;
  readonly velocityZ: number;
  readonly normalX: number;
  readonly normalZ: number;
  readonly restitution: number;
  readonly otherInverseMass: number;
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
  yawRate = 0;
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
  stunTime = 0;
  tumbleTime = 0;
  tumbleAngle = 0;
  curbBounce = 0;
  speedScale = 1;
  trickPending = false;
  steer = 0;
  surface: Surface = "road";
  readonly racer: Racer;

  constructor(racer: Racer, x: number, z: number, heading: number) {
    this.racer = racer;
    this.x = x;
    this.z = z;
    this.heading = heading;
  }

  get mass(): number {
    return this.racer.weight;
  }

  get forwardSpeed(): number {
    return this.velocityX * Math.sin(this.heading) + this.velocityZ * Math.cos(this.heading);
  }

  get lateralSpeed(): number {
    return -this.velocityX * Math.cos(this.heading) + this.velocityZ * Math.sin(this.heading);
  }

  get topSpeed(): number {
    return (
      baseTopSpeed *
      this.racer.topSpeed *
      this.speedScale *
      surfaceGrip[this.surface].topSpeed *
      (this.starTime > 0 ? 1.12 : 1) *
      (this.shrinkTime > 0 ? 0.72 : 1)
    );
  }

  get controllable(): boolean {
    return this.spinTime <= 0 && this.tumbleTime <= 0;
  }

  placeAt(x: number, z: number, heading: number): void {
    this.x = x;
    this.z = z;
    this.y = 0;
    this.heading = heading;
    this.velocityX = 0;
    this.velocityZ = 0;
    this.velocityY = 0;
    this.yawRate = 0;
    this.grounded = true;
    this.drifting = false;
    this.driftCharge = 0;
    this.boostTime = 0;
    this.spinTime = 0;
    this.stunTime = 0;
    this.tumbleTime = 0;
    this.tumbleAngle = 0;
    this.starTime = 0;
    this.shrinkTime = 0;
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

  hullCenters(): readonly (readonly [number, number])[] {
    const forwardX = Math.sin(this.heading) * kartHalfLength;
    const forwardZ = Math.cos(this.heading) * kartHalfLength;
    return [
      [this.x + forwardX, this.z + forwardZ],
      [this.x - forwardX, this.z - forwardZ],
    ];
  }

  applyImpulse(target: ImpulseTarget): ImpulseResult {
    const offsetX = target.x - this.x;
    const offsetZ = target.z - this.z;
    const lever = target.normalX * offsetZ - target.normalZ * offsetX;
    const headingRate = -this.yawRate;
    const pointVelocityX = this.velocityX + headingRate * offsetZ - target.velocityX;
    const pointVelocityZ = this.velocityZ - headingRate * offsetX - target.velocityZ;
    const closing = pointVelocityX * target.normalX + pointVelocityZ * target.normalZ;
    if (closing >= 0) return { closing: 0, impulse: 0 };
    const inertia = this.mass * inertiaFactor;
    const effective = 1 / this.mass + target.otherInverseMass + (lever * lever) / inertia;
    const impulse = (-(1 + target.restitution) * closing) / effective;
    this.velocityX += (impulse * target.normalX) / this.mass;
    this.velocityZ += (impulse * target.normalZ) / this.mass;
    this.yawRate -= (impulse * lever) / inertia;
    const tangentX = -target.normalZ;
    const tangentZ = target.normalX;
    const sliding = pointVelocityX * tangentX + pointVelocityZ * tangentZ;
    const tangentLever = tangentX * offsetZ - tangentZ * offsetX;
    const tangentEffective =
      1 / this.mass + target.otherInverseMass + (tangentLever * tangentLever) / inertia;
    const friction = Math.max(-impulse * 0.3, Math.min(impulse * 0.3, -sliding / tangentEffective));
    this.velocityX += (friction * tangentX) / this.mass;
    this.velocityZ += (friction * tangentZ) / this.mass;
    this.yawRate -= (friction * tangentLever) / inertia;
    return { closing: -closing, impulse };
  }

  receiveImpulse(impulseX: number, impulseZ: number, pointX: number, pointZ: number): void {
    const lever = impulseX * (pointZ - this.z) - impulseZ * (pointX - this.x);
    this.velocityX += impulseX / this.mass;
    this.velocityZ += impulseZ / this.mass;
    this.yawRate -= lever / (this.mass * inertiaFactor);
  }

  absorbCrash(impact: number, normalX: number, normalZ: number): boolean {
    if (impact < hardCrashSpeed || this.starTime > 0) return false;
    this.drifting = false;
    this.driftCharge = 0;
    this.boostTime = 0;
    this.stunTime = Math.max(this.stunTime, Math.min(0.9, impact / 45));
    const headOn = -(Math.sin(this.heading) * normalX + Math.cos(this.heading) * normalZ);
    if (impact < wreckSpeed || Math.abs(headOn) < 0.55 || !this.grounded) return false;
    this.tumbleTime = 1.15;
    this.velocityY = 6 + impact * 0.12;
    this.grounded = false;
    this.velocityX *= 0.55;
    this.velocityZ *= 0.55;
    return true;
  }

  step(controls: KartControls, deltaTime: number, map: CityMap): KartStepEvents {
    const active = this.controllable ? controls : idleControls;
    this.tickTimers(deltaTime);
    const control = this.stunTime > 0 ? 0.35 : 1;
    this.steer += (active.steer * control - this.steer) * Math.min(1, deltaTime * 12);
    const wasDrifting = this.drifting;
    const turboTier = this.updateDrift(active);
    const hopped = !wasDrifting && this.drifting;
    const previousSurface = this.surface;
    this.surface = map.surfaceAt(this.x, this.z);
    const curb =
      this.grounded &&
      previousSurface !== this.surface &&
      (previousSurface === "road" || this.surface === "road") &&
      Math.abs(this.forwardSpeed) > 8;
    if (curb) {
      this.velocityX *= 0.975;
      this.velocityZ *= 0.975;
      this.curbBounce = Math.min(0.35, Math.abs(this.forwardSpeed) * 0.006);
    }
    this.rotate(active, deltaTime);
    this.applyDrive(active, deltaTime, control);
    this.x += this.velocityX * deltaTime;
    this.z += this.velocityZ * deltaTime;
    const landing = this.updateVertical(active, deltaTime);
    const crash = this.resolveWalls(map);
    return {
      crash,
      landingSpeed: landing.speed,
      turboTier,
      trickLanded: landing.trick,
      hopped,
      curb,
    };
  }

  private tickTimers(deltaTime: number): void {
    if (this.spinTime > 0) {
      this.spinTime = Math.max(0, this.spinTime - deltaTime);
      this.spinAngle += deltaTime * 13;
    } else {
      this.spinAngle = 0;
    }
    if (this.tumbleTime > 0) {
      this.tumbleTime = Math.max(0, this.tumbleTime - deltaTime);
      this.tumbleAngle = this.tumbleTime > 0 ? this.tumbleAngle + deltaTime * 11 : 0;
    }
    this.stunTime = Math.max(0, this.stunTime - deltaTime);
    this.curbBounce = Math.max(0, this.curbBounce - deltaTime * 1.6);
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
      speed > 18
    ) {
      this.drifting = true;
      this.driftDirection = Math.sign(controls.steer);
      this.driftCharge = 0;
      this.velocityY = 5.5;
      this.grounded = false;
      return 0;
    }
    if (controls.drift && !this.grounded && this.tumbleTime <= 0 && this.airborneTime > 0.5) {
      this.trickPending = true;
    }
    if (this.drifting && (!controls.drift || speed < 12)) {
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
    const grip = surfaceGrip[this.surface].grip;
    let target: number;
    if (this.drifting) {
      const along = controls.steer * this.driftDirection;
      target = this.driftDirection * (1.05 + 0.85 * along) * this.racer.handling;
      this.driftCharge += deltaTime * (0.55 + 0.9 * Math.max(0, along));
    } else {
      const steerAngle = this.steer * (0.62 - 0.4 * Math.min(1, Math.abs(speed) / baseTopSpeed));
      const kinematic = (speed * Math.tan(steerAngle) * this.racer.handling) / wheelBase;
      const limit = (34 * grip) / Math.max(6, Math.abs(speed));
      target = Math.max(-limit, Math.min(limit, kinematic));
    }
    if (!this.grounded) target = this.yawRate;
    const response = this.grounded ? (this.drifting ? 7 : 9) * grip : 0.4;
    const mismatch = Math.abs(target - this.yawRate);
    const settle = mismatch > 2.5 ? response * 0.35 : response;
    this.yawRate += (target - this.yawRate) * (1 - Math.exp(-settle * deltaTime));
    this.heading = wrapAngle(this.heading - this.yawRate * deltaTime);
  }

  private applyDrive(controls: KartControls, deltaTime: number, control: number): void {
    const forwardX = Math.sin(this.heading);
    const forwardZ = Math.cos(this.heading);
    const rightX = -forwardZ;
    const rightZ = forwardX;
    let forward = this.velocityX * forwardX + this.velocityZ * forwardZ;
    let lateral = this.velocityX * rightX + this.velocityZ * rightZ;
    const top = this.topSpeed;
    const ground = surfaceGrip[this.surface];
    if (this.boostTime > 0 && forward < top * boostFactor) {
      forward = Math.min(top * boostFactor, forward + 95 * deltaTime);
    }
    if (this.grounded) {
      const throttle = controls.throttle * control;
      if (throttle > 0 && forward < top) {
        const reverseFactor = forward < 0 ? 3 : 1;
        forward +=
          32 *
          this.racer.acceleration *
          throttle *
          (1 - (0.65 * Math.max(0, forward)) / top) *
          reverseFactor *
          deltaTime;
      } else if (forward > top && this.boostTime <= 0) {
        forward -= (forward - top) * 1.6 * deltaTime;
      }
      if (controls.brake) {
        forward = Math.max(-16, forward - (forward > 0 ? 70 : 22) * deltaTime);
      } else if (throttle <= 0) {
        forward -= forward * (0.65 + ground.drag) * deltaTime;
      }
      forward -= forward * ground.drag * 0.4 * deltaTime;
      const lateralGrip =
        (this.drifting ? 11 : this.spinTime > 0 ? 14 : this.stunTime > 0 ? 18 : 34) * ground.grip;
      const sliding = Math.max(0, Math.abs(lateral) - lateralGrip * deltaTime);
      lateral = Math.sign(lateral) * sliding * Math.exp(-1.2 * deltaTime);
      if (this.drifting) lateral -= this.driftDirection * Math.abs(forward) * 0.32 * deltaTime;
    } else {
      forward -= forward * 0.05 * deltaTime;
      lateral *= Math.exp(-0.8 * deltaTime);
    }
    this.velocityX = forwardX * forward + rightX * lateral;
    this.velocityZ = forwardZ * forward + rightZ * lateral;
  }

  private updateVertical(
    controls: KartControls,
    deltaTime: number,
  ): { readonly speed: number; readonly trick: boolean } {
    if (this.grounded) {
      this.y = 0;
      this.velocityY = 0;
      this.airborneTime = 0;
      return { speed: 0, trick: false };
    }
    this.velocityY -= gravity * deltaTime;
    this.y += this.velocityY * deltaTime;
    this.airborneTime += deltaTime;
    if (this.y > 0) return { speed: 0, trick: false };
    const speed = -this.velocityY;
    const trick = this.trickPending;
    this.y = 0;
    this.velocityY = 0;
    this.grounded = true;
    this.trickPending = false;
    if (trick) this.boost(0.75);
    if (this.drifting && !controls.drift) this.drifting = false;
    return { speed: this.airborneTime > 0.35 ? speed : 0, trick };
  }

  private resolveWalls(map: CityMap): CrashEvent | null {
    let strongest: CrashEvent | null = null;
    for (const [centerX, centerZ] of this.hullCenters()) {
      const contacts = map.contacts(centerX, centerZ, kartHullRadius);
      let deepest: WallContact | null = null;
      for (const contact of contacts) {
        if (deepest === null || contact.depth > deepest.depth) deepest = contact;
      }
      if (deepest === null) continue;
      this.x += deepest.normalX * deepest.depth;
      this.z += deepest.normalZ * deepest.depth;
      const { closing: impact } = this.applyImpulse({
        x: deepest.pointX,
        z: deepest.pointZ,
        velocityX: 0,
        velocityZ: 0,
        normalX: deepest.normalX,
        normalZ: deepest.normalZ,
        restitution: 0.32,
        otherInverseMass: 0,
      });
      if (impact > 0 && (strongest === null || impact > strongest.impact)) {
        strongest = {
          impact,
          x: deepest.pointX,
          z: deepest.pointZ,
          normalX: deepest.normalX,
          normalZ: deepest.normalZ,
          wrecked: false,
        };
      }
    }
    if (strongest === null) return null;
    const wrecked = this.absorbCrash(strongest.impact, strongest.normalX, strongest.normalZ);
    return { ...strongest, wrecked };
  }
}
