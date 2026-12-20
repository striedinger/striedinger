import { Sprite, SpriteMaterial } from "three";

import type { CityMap, RoadSpot } from "../map/city-map";
import type { ItemKind } from "./items";
import type { SceneTarget } from "./scene-target";

import { racerAt } from "./characters";
import { createLabelTexture } from "./city-textures";
import { KartBrain } from "./kart-ai";
import { createKartModel, kartModelScale, type KartModel } from "./kart-model";
import { chargeTier, KartBody } from "./kart-physics";
import { hasFlag, kartFlags, type KartSnapshot } from "./net-messages";

export interface RacerView {
  readonly id: string;
  readonly name: string;
  readonly racerIndex: number;
  readonly x: number;
  readonly z: number;
  readonly heading: number;
  readonly velocityX: number;
  readonly velocityZ: number;
  readonly score: number;
  readonly starActive: boolean;
  readonly isLocal: boolean;
  readonly isPlayer: boolean;
}

export interface KartPose {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly heading: number;
  readonly speed: number;
  readonly steer: number;
  readonly drifting: boolean;
  readonly driftDirection: number;
  readonly chargeTier: number;
  readonly boosting: boolean;
  readonly star: boolean;
  readonly shrunk: boolean;
  readonly spinAngle: number;
  readonly grounded: boolean;
  readonly tumbleAngle: number;
  readonly curbBounce: number;
}

function createNameTag(name: string, color: string): Sprite {
  const sprite = new Sprite(
    new SpriteMaterial({
      map: createLabelTexture(name, color),
      depthWrite: false,
      transparent: true,
    }),
  );
  sprite.scale.set(3.4 / kartModelScale, 0.85 / kartModelScale, 1);
  sprite.position.y = 2.5 / kartModelScale;
  return sprite;
}

export class KartVisual {
  readonly model: KartModel;
  private readonly tag: Sprite | null;
  private wheelSpin = 0;
  private driftYaw = 0;
  private roll = 0;
  private pitch = 0;
  private scale = 1;
  private lastSpeed = 0;

  constructor(scene: SceneTarget, racerIndex: number, name: string | null) {
    this.model = createKartModel(racerAt(racerIndex));
    this.tag = name === null ? null : createNameTag(name, "#ffffff");
    if (this.tag !== null) this.model.root.add(this.tag);
    scene.add(this.model.root);
  }

  update(pose: KartPose, deltaTime: number, time: number): void {
    const { root, body, wheels, steeringPivots, steeringWheel, flames, paint, driver, head } =
      this.model;
    const blend = 1 - Math.exp(-deltaTime * 10);
    this.driftYaw += ((pose.drifting ? -pose.driftDirection * 0.42 : 0) - this.driftYaw) * blend;
    root.position.set(pose.x, pose.y + 0.09, pose.z);
    root.rotation.y = pose.heading + this.driftYaw + pose.spinAngle;
    this.scale += ((pose.shrunk ? 0.6 : 1) - this.scale) * blend;
    root.scale.setScalar(this.scale * kartModelScale);
    this.wheelSpin += pose.speed * deltaTime * 1.7;
    for (const wheel of wheels) wheel.rotation.x = this.wheelSpin;
    for (const pivot of steeringPivots) pivot.rotation.y = -pose.steer * 0.42;
    steeringWheel.rotation.z = pose.steer * 1.3;
    driver.rotation.z += (pose.steer * 0.12 - driver.rotation.z) * blend;
    head.rotation.y += (-pose.steer * 0.35 - head.rotation.y) * blend;
    head.rotation.x = Math.sin(time * 6 + pose.x) * 0.03;
    const acceleration = deltaTime > 0 ? (pose.speed - this.lastSpeed) / deltaTime : 0;
    this.lastSpeed = pose.speed;
    const targetRoll =
      (pose.drifting ? pose.driftDirection * 0.1 : pose.steer * 0.07) *
      Math.min(1, Math.abs(pose.speed) / 30);
    this.roll += (targetRoll - this.roll) * blend;
    this.pitch += (Math.max(-0.08, Math.min(0.08, -acceleration * 0.003)) - this.pitch) * blend;
    const bounce = pose.curbBounce * Math.abs(Math.sin(pose.curbBounce * 30));
    body.rotation.set(this.pitch - pose.tumbleAngle - bounce * 0.25, 0, this.roll);
    body.position.y =
      (pose.grounded
        ? Math.sin(time * 28 + pose.x) * 0.025 * Math.min(1, Math.abs(pose.speed) / 20)
        : 0) +
      bounce +
      (pose.tumbleAngle === 0 ? 0 : 0.9 * Math.abs(Math.sin(pose.tumbleAngle / 2)));
    for (const flame of flames) {
      flame.visible = pose.boosting;
      flame.scale.set(1, 0.8 + Math.random() * 0.6, 1);
    }
    paint.emissive.setHex(
      pose.star ? (Math.floor(time * 12) % 2 === 0 ? 0x806000 : 0x402a00) : 0x000000,
    );
  }

  showTagFrom(cameraX: number, cameraZ: number): void {
    if (this.tag === null) return;
    const { position } = this.model.root;
    const distance = Math.hypot(position.x - cameraX, position.z - cameraZ);
    this.tag.visible = distance > 10 && distance < 220;
  }

  dispose(scene: SceneTarget): void {
    scene.remove(this.model.root);
  }
}

export class LocalKart implements RacerView {
  readonly id: string;
  readonly name: string;
  readonly racerIndex: number;
  readonly body: KartBody;
  readonly brain: KartBrain | null;
  readonly visual: KartVisual;
  readonly isLocal = true;
  readonly isPlayer: boolean;
  item: ItemKind | null = null;
  itemCount = 0;
  rollTime = 0;
  score = 0;

  constructor(
    scene: SceneTarget,
    options: {
      readonly id: string;
      readonly name: string;
      readonly racerIndex: number;
      readonly brainSeed: number | null;
      readonly map: CityMap;
      readonly spot: RoadSpot;
    },
  ) {
    this.id = options.id;
    this.name = options.name;
    this.racerIndex = options.racerIndex;
    const { spot } = options;
    this.brain =
      options.brainSeed === null ? null : new KartBrain(options.brainSeed, options.map, spot);
    this.isPlayer = options.brainSeed === null;
    this.body = new KartBody(racerAt(options.racerIndex), spot.x, spot.z, spot.heading);
    this.visual = new KartVisual(scene, options.racerIndex, this.isPlayer ? null : options.name);
  }

  get x(): number {
    return this.body.x;
  }

  get z(): number {
    return this.body.z;
  }

  get heading(): number {
    return this.body.heading;
  }

  get velocityX(): number {
    return this.body.velocityX;
  }

  get velocityZ(): number {
    return this.body.velocityZ;
  }

  get starActive(): boolean {
    return this.body.starTime > 0;
  }

  get rolling(): boolean {
    return this.rollTime > 0;
  }

  startRoll(): boolean {
    if (this.item !== null || this.rollTime > 0) return false;
    this.rollTime = 1.1;
    return true;
  }

  tickRoll(deltaTime: number, choose: () => ItemKind): void {
    if (this.rollTime <= 0) return;
    this.rollTime -= deltaTime;
    if (this.rollTime > 0) return;
    this.item = choose();
    this.itemCount = this.item === "triple" ? 3 : 1;
  }

  consumeItem(): ItemKind | null {
    const { item } = this;
    if (item === null || this.rollTime > 0 || this.body.spinTime > 0) return null;
    this.itemCount -= 1;
    if (this.itemCount <= 0) {
      this.item = null;
      this.itemCount = 0;
    }
    return item;
  }

  clearItem(): void {
    this.item = null;
    this.itemCount = 0;
    this.rollTime = 0;
  }

  get pose(): KartPose {
    const { body } = this;
    return {
      x: body.x,
      y: body.y,
      z: body.z,
      heading: body.heading,
      speed: body.forwardSpeed,
      steer: body.steer,
      drifting: body.drifting,
      driftDirection: body.driftDirection,
      chargeTier: chargeTier(body.driftCharge),
      boosting: body.boostTime > 0,
      star: body.starTime > 0,
      shrunk: body.shrinkTime > 0,
      spinAngle: body.spinAngle,
      grounded: body.grounded,
      tumbleAngle: body.tumbleAngle,
      curbBounce: body.curbBounce,
    };
  }

  snapshot(): KartSnapshot {
    const { body } = this;
    let flags = 0;
    if (body.drifting) flags |= kartFlags.drifting;
    if (body.driftDirection > 0) flags |= kartFlags.driftRight;
    if (body.boostTime > 0) flags |= kartFlags.boosting;
    if (body.starTime > 0) flags |= kartFlags.star;
    if (body.shrinkTime > 0) flags |= kartFlags.shrunk;
    if (body.spinTime > 0) flags |= kartFlags.spinning;
    if (body.grounded) flags |= kartFlags.grounded;
    if (body.tumbleTime > 0) flags |= kartFlags.tumbling;
    return {
      id: this.id,
      racerIndex: this.racerIndex,
      name: this.name,
      x: body.x,
      z: body.z,
      y: body.y,
      heading: body.heading,
      velocityX: body.velocityX,
      velocityZ: body.velocityZ,
      flags,
      chargeTier: chargeTier(body.driftCharge),
      score: this.score,
    };
  }
}

export class RemoteKart implements RacerView {
  readonly id: string;
  readonly isLocal = false;
  readonly isPlayer = false;
  readonly visual: KartVisual;
  name: string;
  racerIndex: number;
  ownerPeerId: string;
  lastSeen = 0;
  private latest: KartSnapshot;
  private displayX: number;
  private displayZ: number;
  private displayY: number;
  private displayHeading: number;
  private received = 0;

  constructor(scene: SceneTarget, ownerPeerId: string, snapshot: KartSnapshot, now: number) {
    this.id = snapshot.id;
    this.ownerPeerId = ownerPeerId;
    this.name = snapshot.name;
    this.racerIndex = snapshot.racerIndex;
    this.latest = snapshot;
    this.displayX = snapshot.x;
    this.displayZ = snapshot.z;
    this.displayY = snapshot.y;
    this.displayHeading = snapshot.heading;
    this.received = now;
    this.lastSeen = now;
    this.visual = new KartVisual(
      scene,
      snapshot.racerIndex,
      snapshot.name.length > 0 ? snapshot.name : racerAt(snapshot.racerIndex).name,
    );
  }

  receive(snapshot: KartSnapshot, now: number): void {
    this.latest = snapshot;
    this.received = now;
    this.lastSeen = now;
    this.name = snapshot.name;
  }

  get x(): number {
    return this.displayX;
  }

  get z(): number {
    return this.displayZ;
  }

  get heading(): number {
    return this.displayHeading;
  }

  get velocityX(): number {
    return this.latest.velocityX;
  }

  get velocityZ(): number {
    return this.latest.velocityZ;
  }

  get score(): number {
    return this.latest.score;
  }

  get starActive(): boolean {
    return hasFlag(this.latest.flags, kartFlags.star);
  }

  advance(now: number, deltaTime: number, time: number): void {
    const age = Math.min(0.25, (now - this.received) / 1000);
    const targetX = this.latest.x + this.latest.velocityX * age;
    const targetZ = this.latest.z + this.latest.velocityZ * age;
    const blend = 1 - Math.exp(-deltaTime * 14);
    const jump = Math.hypot(targetX - this.displayX, targetZ - this.displayZ) > 30;
    this.displayX = jump ? targetX : this.displayX + (targetX - this.displayX) * blend;
    this.displayZ = jump ? targetZ : this.displayZ + (targetZ - this.displayZ) * blend;
    this.displayY += (this.latest.y - this.displayY) * blend;
    let turn = this.latest.heading - this.displayHeading;
    while (turn > Math.PI) turn -= Math.PI * 2;
    while (turn < -Math.PI) turn += Math.PI * 2;
    this.displayHeading += turn * blend;
    const flags = this.latest.flags;
    const speed = Math.hypot(this.latest.velocityX, this.latest.velocityZ);
    this.visual.update(
      {
        x: this.displayX,
        y: this.displayY,
        z: this.displayZ,
        heading: this.displayHeading,
        speed,
        steer: Math.max(-1, Math.min(1, -turn * 4)),
        drifting: hasFlag(flags, kartFlags.drifting),
        driftDirection: hasFlag(flags, kartFlags.driftRight) ? 1 : -1,
        chargeTier: this.latest.chargeTier,
        boosting: hasFlag(flags, kartFlags.boosting),
        star: hasFlag(flags, kartFlags.star),
        shrunk: hasFlag(flags, kartFlags.shrunk),
        spinAngle: hasFlag(flags, kartFlags.spinning) ? time * 13 : 0,
        grounded: hasFlag(flags, kartFlags.grounded),
        tumbleAngle: hasFlag(flags, kartFlags.tumbling) ? time * 11 : 0,
        curbBounce: 0,
      },
      deltaTime,
      time,
    );
  }
}
