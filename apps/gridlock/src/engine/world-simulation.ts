import type { Group } from "three";

import type { ReadonlyValue } from "../lib/values";
import type { CityMap, RoadSpot } from "../map/city-map";
import type { SoundEffect } from "./game-audio";
import type { HudMessage, LeaderRow } from "./hud-state";
import type { BlastMessage, HitMessage, KartSnapshot, TakeMessage } from "./net-messages";
import type { RadarBlip } from "./radar";
import type { SceneTarget } from "./scene-target";

import { chargeColor, ParticleSystem, SkidMarks, sparkColors } from "./effects";
import { ItemBoxField } from "./item-boxes";
import { pickItem, ProjectileBody, type ProjectileLaunch } from "./items";
import { LocalKart, RemoteKart, type RacerView } from "./kart-entity";
import {
  chargeTier,
  kartHullRadius,
  type CrashEvent,
  type KartControls,
  type KartStepEvents,
} from "./kart-physics";
import { createGatorModel, createProjectileModel, TrafficFleet } from "./world-objects";

const physicsStep = 1 / 120;
const blackoutRadius = 140;
const gatorRange = 320;
const pigeonRange = 240;
const cabCount = 80;
const steamRange = 260;
const cabCircleOffsets = [-1.9, 0, 1.9] as const;
const cabCircleRadius = 1.3;

export interface WorldHooks {
  readonly launch: (launch: ProjectileLaunch) => void;
  readonly hit: (hit: HitMessage) => void;
  readonly blast: (blast: BlastMessage) => void;
  readonly take: (take: TakeMessage) => void;
  readonly sound: (effect: SoundEffect) => void;
  readonly message: (message: HudMessage) => void;
  readonly shake: (amount: number) => void;
  readonly haptic: (pattern: number) => void;
}

interface ActiveProjectile {
  readonly body: ProjectileBody;
  readonly model: Group;
}

interface PendingGator {
  readonly targetId: string;
  readonly sourceId: string;
  remaining: number;
  popped: number;
}

interface LocalKartOptions {
  readonly id: string;
  readonly name: string;
  readonly racerIndex: number;
  readonly brainSeed: number | null;
}

export class WorldSimulation {
  readonly locals: LocalKart[] = [];
  readonly remotes = new Map<string, RemoteKart>();
  readonly particles: ParticleSystem;
  private readonly skids: SkidMarks;
  private readonly boxes: ItemBoxField;
  private readonly traffic: TrafficFleet;
  private readonly projectiles = new Map<string, ActiveProjectile>();
  private readonly gatorModel: Group;
  private gator: PendingGator | null = null;
  private readonly scene: SceneTarget;
  private readonly map: CityMap;
  private readonly hooks: WorldHooks;
  private readonly steamVents: readonly (readonly [number, number])[];
  private accumulator = 0;
  private viewX = 0;
  private viewZ = 0;
  private projectileCounter = 0;

  constructor(
    scene: SceneTarget,
    map: CityMap,
    hooks: WorldHooks,
    particleLimit: number,
    steamVents: readonly (readonly [number, number])[],
    worldSeconds: number,
  ) {
    this.scene = scene;
    this.map = map;
    this.hooks = hooks;
    this.steamVents = steamVents;
    this.particles = new ParticleSystem(scene, particleLimit);
    this.skids = new SkidMarks(scene, 700);
    this.boxes = new ItemBoxField(scene, map, worldSeconds);
    this.traffic = new TrafficFleet(scene, map, cabCount);
    this.gatorModel = createGatorModel();
    scene.add(this.gatorModel);
  }

  setViewpoint(x: number, z: number): void {
    this.viewX = x;
    this.viewZ = z;
  }

  get player(): LocalKart | undefined {
    for (const kart of this.locals) if (kart.isPlayer) return kart;
    return undefined;
  }

  private findLocal(id: string): LocalKart | undefined {
    for (const kart of this.locals) if (kart.id === id) return kart;
    return undefined;
  }

  spawnSpot(): RoadSpot {
    return this.map.randomRoadSpot(Math.random, 0.4);
  }

  addLocal(options: LocalKartOptions): LocalKart {
    const kart = new LocalKart(this.scene, { ...options, map: this.map, spot: this.spawnSpot() });
    this.locals.push(kart);
    return kart;
  }

  removeLocal(id: string): void {
    const kart = this.findLocal(id);
    if (kart === undefined) return;
    kart.visual.dispose(this.scene);
    this.locals.splice(this.locals.indexOf(kart), 1);
  }

  removeRemote(id: string): void {
    const kart = this.remotes.get(id);
    if (kart === undefined) return;
    kart.visual.dispose(this.scene);
    this.remotes.delete(id);
  }

  receiveRemote(peerId: string, snapshot: KartSnapshot, now: number): void {
    const existing = this.remotes.get(snapshot.id);
    if (existing !== undefined && existing.racerIndex === snapshot.racerIndex) {
      existing.receive(snapshot, now);
      return;
    }
    if (existing !== undefined) existing.visual.dispose(this.scene);
    this.remotes.set(snapshot.id, new RemoteKart(this.scene, peerId, snapshot, now));
  }

  pruneRemotes(now: number, staleMilliseconds: number): void {
    for (const [id, kart] of this.remotes) {
      if (now - kart.lastSeen <= staleMilliseconds) continue;
      kart.visual.dispose(this.scene);
      this.remotes.delete(id);
    }
  }

  removePeer(peerId: string): void {
    for (const [id, kart] of this.remotes) {
      if (kart.ownerPeerId !== peerId) continue;
      kart.visual.dispose(this.scene);
      this.remotes.delete(id);
    }
  }

  updateNameTags(cameraX: number, cameraZ: number): void {
    for (const kart of this.locals) kart.visual.showTagFrom(cameraX, cameraZ);
    for (const kart of this.remotes.values()) kart.visual.showTagFrom(cameraX, cameraZ);
  }

  clearProjectiles(): void {
    for (const projectile of this.projectiles.values()) this.scene.remove(projectile.model);
    this.projectiles.clear();
    this.gator = null;
    this.gatorModel.visible = false;
  }

  findRacer(id: string): RacerView | undefined {
    return this.findLocal(id) ?? this.remotes.get(id);
  }

  clearRacers(): void {
    for (const kart of this.locals) kart.visual.dispose(this.scene);
    this.locals.length = 0;
    for (const kart of this.remotes.values()) kart.visual.dispose(this.scene);
    this.remotes.clear();
    this.clearProjectiles();
  }

  leaders(playerId: string, limit: number): LeaderRow[] {
    const everyone: RacerView[] = [...this.locals, ...this.remotes.values()];
    everyone.sort(function byScore(first, second) {
      return second.score - first.score || first.id.localeCompare(second.id);
    });
    return everyone.slice(0, limit).map(function toRow(racer) {
      return {
        id: racer.id,
        name: racer.name,
        score: racer.score,
        isPlayer: racer.id === playerId,
      };
    });
  }

  radarBlips(): RadarBlip[] {
    const blips: RadarBlip[] = [];
    for (const box of this.boxes.available) blips.push({ x: box.x, z: box.z, kind: "box" });
    for (const kart of this.locals) {
      if (!kart.isPlayer) blips.push({ x: kart.x, z: kart.z, kind: "rival" });
    }
    for (const kart of this.remotes.values()) blips.push({ x: kart.x, z: kart.z, kind: "rival" });
    return blips;
  }

  receiveHit(hit: HitMessage): void {
    if (hit.projectileId !== null) this.removeProjectile(hit.projectileId);
    this.award(hit.attackerId);
  }

  receiveTake(take: TakeMessage): void {
    this.boxes.take(take.slot, take.generation);
  }

  private award(attackerId: string): void {
    const attacker = this.findLocal(attackerId);
    if (attacker === undefined) return;
    attacker.score += 1;
    if (!attacker.isPlayer) return;
    this.hooks.message("hit");
    this.hooks.sound("score");
  }

  private credit(attackerId: string, victimId: string, projectileId: string | null): void {
    const attackerIsLocal = this.findLocal(attackerId) !== undefined;
    if (projectileId !== null || !attackerIsLocal) this.hooks.hit({ projectileId, attackerId });
    if (attackerId !== victimId) this.award(attackerId);
  }

  private nearestRival<Kart extends LocalKart>(
    kart: ReadonlyValue<Kart>,
    range: number,
    cone: number,
  ): RacerView | undefined {
    const forwardX = Math.sin(kart.heading);
    const forwardZ = Math.cos(kart.heading);
    let best: RacerView | undefined;
    let bestDistance = range;
    for (const other of [...this.locals, ...this.remotes.values()]) {
      if (other.id === kart.id) continue;
      const deltaX = other.x - kart.x;
      const deltaZ = other.z - kart.z;
      const distance = Math.hypot(deltaX, deltaZ);
      if (distance >= bestDistance || distance === 0) continue;
      if ((deltaX * forwardX + deltaZ * forwardZ) / distance < cone) continue;
      best = other;
      bestDistance = distance;
    }
    return best;
  }

  addProjectile(launch: ProjectileLaunch): void {
    if (this.projectiles.has(launch.id)) return;
    const model = createProjectileModel(launch.kind);
    this.scene.add(model);
    this.projectiles.set(launch.id, { body: new ProjectileBody(launch), model });
  }

  removeProjectile(id: string): void {
    const projectile = this.projectiles.get(id);
    if (projectile === undefined) return;
    this.scene.remove(projectile.model);
    this.projectiles.delete(id);
    this.burst(projectile.body.x, 1, projectile.body.z, 0xffffff, 6);
  }

  applyBlast(blast: BlastMessage): void {
    if (blast.kind === "blackout") {
      const source = this.findRacer(blast.sourceId);
      if (source === undefined) return;
      let playerNear = false;
      for (const kart of this.locals) {
        if (Math.hypot(kart.x - source.x, kart.z - source.z) > blackoutRadius) continue;
        if (kart.isPlayer) playerNear = true;
        if (kart.id === blast.sourceId || kart.body.starTime > 0) continue;
        kart.body.shrinkTime = 4;
        if (!kart.body.hit(0.9)) continue;
        this.credit(blast.sourceId, kart.id, null);
        if (kart.isPlayer) this.hooks.message("blackout");
      }
      if (playerNear) this.hooks.sound("blackout");
      return;
    }
    if (blast.targetId === null) return;
    this.gator = { targetId: blast.targetId, sourceId: blast.sourceId, remaining: 2.2, popped: 0 };
    if (this.player?.id === blast.targetId) this.hooks.message("gator");
  }

  useItem<Kart extends LocalKart>(kart: ReadonlyValue<Kart>): void {
    const item = kart.consumeItem();
    if (item === null) return;
    const { body } = kart;
    const forwardX = Math.sin(body.heading);
    const forwardZ = Math.cos(body.heading);
    if (kart.isPlayer) this.hooks.sound("item");
    if (item === "espresso" || item === "triple") {
      body.boost(1.3);
      if (kart.isPlayer) this.hooks.sound("boost");
      return;
    }
    this.projectileCounter += 1;
    const id = `${kart.id}:${this.projectileCounter}`;
    if (item === "pizza" || item === "hubcap" || item === "pigeon") {
      const behind = item === "pizza";
      const ahead = item === "pigeon" ? this.nearestRival(kart, pigeonRange, 0.2) : undefined;
      const launch: ProjectileLaunch = {
        id,
        kind: item,
        ownerId: kart.id,
        x: body.x + forwardX * (behind ? -3.8 : 3.6),
        z: body.z + forwardZ * (behind ? -3.8 : 3.6),
        directionX: forwardX,
        directionZ: forwardZ,
        speed: behind ? 0 : Math.max(item === "hubcap" ? 95 : 88, body.forwardSpeed + 30),
        targetId: ahead?.id ?? null,
      };
      this.addProjectile(launch);
      this.hooks.launch(launch);
      return;
    }
    if (item === "taxi") {
      body.starTime = 7;
      body.boost(0.6);
      return;
    }
    if (item === "blackout") {
      const blast: BlastMessage = { kind: "blackout", sourceId: kart.id, targetId: null };
      this.applyBlast(blast);
      this.hooks.blast(blast);
      return;
    }
    const target = this.nearestRival(kart, gatorRange, -1);
    if (target === undefined) return;
    const blast: BlastMessage = { kind: "gator", sourceId: kart.id, targetId: target.id };
    this.applyBlast(blast);
    this.hooks.blast(blast);
  }

  step(deltaTime: number, worldSeconds: number, playerControls: KartControls, time: number): void {
    this.traffic.update(
      deltaTime,
      [...this.locals, ...this.remotes.values()],
      this.viewX,
      this.viewZ,
    );
    this.boxes.update(worldSeconds, deltaTime, time, this.viewX, this.viewZ);
    this.accumulator = Math.min(0.1, this.accumulator + deltaTime);
    while (this.accumulator >= physicsStep) {
      this.accumulator -= physicsStep;
      this.fixedStep(playerControls);
    }
    this.updateProjectiles(deltaTime);
    this.updateGator(deltaTime);
    this.interact();
    this.updateItems(deltaTime);
    for (const kart of this.locals) {
      kart.visual.update(kart.pose, deltaTime, time);
      this.emitKartEffects(kart);
    }
    const now = performance.now();
    for (const remote of this.remotes.values()) remote.advance(now, deltaTime, time);
    for (const [x, z] of this.steamVents) {
      if (Math.hypot(x - this.viewX, z - this.viewZ) > steamRange) continue;
      if (Math.random() < deltaTime * 8) {
        this.particles.emit({
          x: x + (Math.random() - 0.5),
          y: 3.4,
          z: z + (Math.random() - 0.5),
          color: 0xffffff,
          size: 2.2,
          life: 2.4,
          velocityX: (Math.random() - 0.5) * 0.8,
          velocityY: 3 + Math.random() * 1.5,
          velocityZ: (Math.random() - 0.5) * 0.8,
          growth: 2.2,
          opacity: 0.55,
        });
      }
    }
    this.particles.update(deltaTime);
  }

  private fixedStep(playerControls: KartControls): void {
    const hazards: ProjectileBody[] = [];
    for (const projectile of this.projectiles.values())
      if (projectile.body.kind === "pizza") hazards.push(projectile.body);
    for (const kart of this.locals) {
      const controls =
        kart.brain === null ? playerControls : kart.brain.think(kart.body, hazards, physicsStep);
      if (kart.brain?.stuck === true) {
        const spot = kart.brain.respawnSpot();
        kart.body.placeAt(spot.x, spot.z, spot.heading);
        kart.brain.relocate(spot);
      }
      const events = kart.body.step(controls, physicsStep, this.map);
      this.handleStepEvents(kart, events);
    }
    this.collideKarts();
  }

  private reportCrash<Kart extends LocalKart>(kart: ReadonlyValue<Kart>, crash: CrashEvent): void {
    if (crash.impact < 5) return;
    this.burst(
      crash.x,
      0.8,
      crash.z,
      crash.impact > 20 ? sparkColors.gold : 0xffffff,
      Math.min(26, Math.floor(crash.impact / 2)),
    );
    if (crash.wrecked) this.burst(kart.x, 1.2, kart.z, 0x9aa0a8, 14);
    if (!kart.isPlayer) return;
    this.hooks.sound(crash.impact > 16 ? "crash" : "bump");
    this.hooks.shake(Math.min(1.2, crash.impact / 32));
    if (crash.impact > 16) this.hooks.haptic(Math.min(90, Math.round(crash.impact * 2)));
    if (crash.wrecked) this.hooks.message("wreck");
  }

  private handleStepEvents<Kart extends LocalKart>(
    kart: ReadonlyValue<Kart>,
    events: KartStepEvents,
  ): void {
    const { body } = kart;
    if (events.crash !== null) this.reportCrash(kart, events.crash);
    if (events.curb && kart.isPlayer) this.hooks.shake(0.12);
    if (events.turboTier > 0 && kart.isPlayer) {
      this.hooks.sound("turbo");
      this.hooks.haptic(15);
    }
    if (events.landingSpeed > 6) {
      this.burst(body.x, 0.4, body.z, 0xd9cbb8, 10);
      if (kart.isPlayer) {
        this.hooks.sound("land");
        this.hooks.shake(0.4);
      }
    }
    if (events.trickLanded && kart.isPlayer) {
      this.hooks.message("trick");
      this.hooks.sound("boost");
    }
  }

  private burst(x: number, y: number, z: number, color: number, count: number): void {
    for (let index = 0; index < count; index += 1) {
      this.particles.emit({
        x,
        y,
        z,
        color,
        size: 0.5,
        life: 0.45,
        velocityX: (Math.random() - 0.5) * 16,
        velocityY: 3 + Math.random() * 8,
        velocityZ: (Math.random() - 0.5) * 16,
        gravity: 24,
        additive: true,
        growth: -0.6,
      });
    }
  }

  private emitKartEffects<Kart extends LocalKart>(kart: ReadonlyValue<Kart>): void {
    const { body } = kart;
    const forwardX = Math.sin(body.heading);
    const forwardZ = Math.cos(body.heading);
    const rightX = -forwardZ;
    const rightZ = forwardX;
    const sliding = Math.abs(body.lateralSpeed) > 9 && body.grounded;
    if ((body.drifting || sliding) && body.grounded) {
      for (const side of [-1, 1]) {
        this.skids.add(
          body.x - forwardX * 0.65 + rightX * side * 0.62,
          body.z - forwardZ * 0.65 + rightZ * side * 0.62,
          Math.atan2(body.velocityX, body.velocityZ),
          Math.hypot(body.velocityX, body.velocityZ) / 60,
        );
      }
      if (Math.random() < 0.5) {
        this.particles.emit({
          x: body.x - forwardX * 1.0,
          y: 0.25,
          z: body.z - forwardZ * 1.0,
          color: 0xdddddd,
          size: 0.7,
          life: 0.7,
          velocityY: 1.4,
          growth: 2.4,
          opacity: 0.35,
        });
      }
    }
    const tier = chargeColor(chargeTier(body.driftCharge));
    if (body.drifting && body.driftCharge >= 0.8) {
      for (const side of [-1, 1]) {
        this.particles.emit({
          x: body.x - forwardX * 0.85 + rightX * side * 0.7,
          y: 0.2,
          z: body.z - forwardZ * 0.85 + rightZ * side * 0.7,
          color: tier,
          size: 0.35,
          life: 0.28,
          velocityX: (Math.random() - 0.5) * 5 - forwardX * 4,
          velocityY: 2 + Math.random() * 4,
          velocityZ: (Math.random() - 0.5) * 5 - forwardZ * 4,
          gravity: 18,
          additive: true,
          growth: -0.5,
        });
      }
    }
    if (body.boostTime > 0) {
      this.particles.emit({
        x: body.x - forwardX * 1.6,
        y: 0.5,
        z: body.z - forwardZ * 1.6,
        color: body.starTime > 0 ? sparkColors.gold : 0xff8a2a,
        size: 0.55,
        life: 0.22,
        velocityX: -forwardX * 10,
        velocityY: 0.6,
        velocityZ: -forwardZ * 10,
        additive: true,
      });
    }
    if (body.spinTime > 0 && Math.random() < 0.35) {
      this.particles.emit({
        x: body.x,
        y: 1.0,
        z: body.z,
        color: 0xffffff,
        size: 0.8,
        life: 0.6,
        velocityY: 2,
        opacity: 0.5,
      });
    }
  }

  private updateProjectiles(deltaTime: number): void {
    for (const [id, projectile] of this.projectiles) {
      const { body } = projectile;
      const target = body.targetId === null ? undefined : this.findRacer(body.targetId);
      const bounced = body.step(deltaTime, target ?? null, this.map);
      if (bounced) this.hooks.sound("bump");
      projectile.model.position.set(body.x, body.y, body.z);
      projectile.model.rotation.y =
        body.kind === "hubcap"
          ? projectile.model.rotation.y + deltaTime * 20
          : Math.atan2(body.directionX, body.directionZ);
      if (body.kind === "pigeon") {
        for (const child of projectile.model.children) {
          if (child.name === "wing")
            child.rotation.z = Math.sin(performance.now() / 30) * 0.6 * Math.sign(child.position.x);
        }
      }
      if (body.life <= 0) {
        this.scene.remove(projectile.model);
        this.projectiles.delete(id);
      }
    }
    for (const [id, projectile] of this.projectiles) {
      if (projectile.body.kind === "pizza") continue;
      for (const [otherId, other] of this.projectiles) {
        if (other.body.kind !== "pizza" || otherId === id) continue;
        if (Math.hypot(other.body.x - projectile.body.x, other.body.z - projectile.body.z) < 1.4) {
          this.removeProjectile(otherId);
          this.removeProjectile(id);
          break;
        }
      }
    }
  }

  private updateGator(deltaTime: number): void {
    const gator = this.gator;
    if (gator === null) return;
    const target = this.findRacer(gator.targetId);
    if (target === undefined) {
      this.gator = null;
      this.gatorModel.visible = false;
      return;
    }
    if (gator.remaining > 0) {
      gator.remaining -= deltaTime;
      if (gator.remaining > 0) return;
      this.gatorModel.visible = true;
      this.gatorModel.position.set(target.x, -3, target.z);
      this.gatorModel.rotation.y = target.heading;
      this.hooks.sound("gator");
      for (const kart of this.locals) {
        if (kart.id === gator.sourceId) continue;
        if (Math.hypot(kart.x - target.x, kart.z - target.z) < 9) {
          kart.body.starTime = 0;
          if (kart.body.hit(1.8)) this.credit(gator.sourceId, kart.id, null);
          kart.body.velocityX = 0;
          kart.body.velocityZ = 0;
          if (kart.isPlayer) {
            this.hooks.shake(1);
            this.hooks.haptic(80);
          }
        }
      }
      this.burst(target.x, 0.5, target.z, 0x7dd87d, 18);
    }
    gator.popped += deltaTime;
    const rise =
      gator.popped < 0.3
        ? -3 + gator.popped * 10
        : gator.popped < 1.1
          ? 0
          : -(gator.popped - 1.1) * 6;
    this.gatorModel.position.y = rise;
    const jaw = this.gatorModel.getObjectByName("jaw");
    if (jaw !== undefined) jaw.rotation.x = -Math.abs(Math.sin(gator.popped * 9)) * 0.7;
    if (gator.popped > 1.6) {
      this.gatorModel.visible = false;
      this.gator = null;
    }
  }

  private collideKarts(): void {
    const { locals } = this;
    for (const [index, kart] of locals.entries()) {
      for (const other of locals.slice(index + 1)) this.collidePair(kart, other, other);
      for (const remote of this.remotes.values()) this.collidePair(kart, remote, null);
      for (const cab of this.traffic.cabs) {
        for (const offset of cabCircleOffsets) {
          this.collideCircle(kart, {
            x: cab.x + cab.headingX * offset,
            z: cab.z + cab.headingZ * offset,
            radius: cabCircleRadius,
            velocityX: cab.headingX * cab.speed,
            velocityZ: cab.headingZ * cab.speed,
          });
        }
      }
    }
  }

  private collideCircle<Kart extends LocalKart>(
    kart: ReadonlyValue<Kart>,
    obstacle: {
      readonly x: number;
      readonly z: number;
      readonly radius: number;
      readonly velocityX: number;
      readonly velocityZ: number;
    },
  ): void {
    const { body } = kart;
    for (const [centerX, centerZ] of body.hullCenters()) {
      const deltaX = centerX - obstacle.x;
      const deltaZ = centerZ - obstacle.z;
      const distance = Math.hypot(deltaX, deltaZ);
      const minimum = kartHullRadius + obstacle.radius;
      if (distance >= minimum || distance < 1e-6) continue;
      const normalX = deltaX / distance;
      const normalZ = deltaZ / distance;
      body.x += normalX * (minimum - distance);
      body.z += normalZ * (minimum - distance);
      const { closing } = body.applyImpulse({
        x: obstacle.x + normalX * obstacle.radius,
        z: obstacle.z + normalZ * obstacle.radius,
        velocityX: obstacle.velocityX,
        velocityZ: obstacle.velocityZ,
        normalX,
        normalZ,
        restitution: 0.4,
        otherInverseMass: 0,
      });
      if (closing <= 0) continue;
      const wrecked = body.absorbCrash(closing, normalX, normalZ);
      this.reportCrash(kart, {
        impact: closing,
        x: obstacle.x + normalX * obstacle.radius,
        z: obstacle.z + normalZ * obstacle.radius,
        normalX,
        normalZ,
        wrecked,
      });
      return;
    }
  }

  private collidePair<Kart extends LocalKart, Other extends RacerView>(
    kart: ReadonlyValue<Kart>,
    other: ReadonlyValue<Other>,
    otherLocal: ReadonlyValue<Kart> | null,
  ): void {
    const { body } = kart;
    const otherBody = otherLocal?.body ?? null;
    const deltaX = body.x - other.x;
    const deltaZ = body.z - other.z;
    const distance = Math.hypot(deltaX, deltaZ);
    const minimum = kartHullRadius * 2 + 0.6;
    if (distance >= minimum || distance < 1e-6) return;
    const normalX = deltaX / distance;
    const normalZ = deltaZ / distance;
    const overlap = minimum - distance;
    const share = otherBody === null ? 1 : 0.5;
    body.x += normalX * overlap * share;
    body.z += normalZ * overlap * share;
    if (otherBody !== null) {
      otherBody.x -= normalX * overlap * share;
      otherBody.z -= normalZ * overlap * share;
    }
    const pointX = other.x + normalX * (minimum / 2);
    const pointZ = other.z + normalZ * (minimum / 2);
    const otherMass = otherBody?.mass ?? 1;
    const { closing, impulse } = body.applyImpulse({
      x: pointX,
      z: pointZ,
      velocityX: otherBody?.velocityX ?? other.velocityX,
      velocityZ: otherBody?.velocityZ ?? other.velocityZ,
      normalX,
      normalZ,
      restitution: 0.55,
      otherInverseMass: 1 / otherMass,
    });
    if (closing <= 0) return;
    otherBody?.receiveImpulse(-normalX * impulse, -normalZ * impulse, pointX, pointZ);
    if (this.starStrike(other.id, other.starActive, kart)) return;
    if (otherLocal !== null && this.starStrike(kart.id, kart.starActive, otherLocal)) return;
    const wrecked = body.absorbCrash(closing * 0.8, normalX, normalZ);
    this.reportCrash(kart, { impact: closing, x: pointX, z: pointZ, normalX, normalZ, wrecked });
    if (otherLocal === null || otherBody === null) return;
    const otherWrecked = otherBody.absorbCrash(closing * 0.8, -normalX, -normalZ);
    this.reportCrash(otherLocal, {
      impact: closing,
      x: pointX,
      z: pointZ,
      normalX: -normalX,
      normalZ: -normalZ,
      wrecked: otherWrecked,
    });
  }

  private starStrike<Kart extends LocalKart>(
    attackerId: string,
    attackerStar: boolean,
    victim: ReadonlyValue<Kart>,
  ): boolean {
    if (!attackerStar || victim.body.starTime > 0 || !victim.body.hit(1)) return false;
    this.credit(attackerId, victim.id, null);
    if (victim.isPlayer) this.hooks.sound("hit");
    return true;
  }

  private interact(): void {
    for (const kart of this.locals) {
      const { body } = kart;
      for (const [id, projectile] of this.projectiles) {
        const projectileBody = projectile.body;
        if (projectileBody.ownerId === kart.id && projectileBody.grace > 0) continue;
        if (
          Math.hypot(kart.x - projectileBody.x, kart.z - projectileBody.z) >=
          projectileBody.hitRadius
        )
          continue;
        if (projectileBody.kind === "pigeon" && Math.abs(projectileBody.y - body.y) > 3.5) continue;
        const struck = body.hit(projectileBody.kind === "pizza" ? 1 : 1.3);
        if (!struck && body.starTime <= 0) continue;
        this.removeProjectile(id);
        this.credit(projectileBody.ownerId, kart.id, id);
        if (kart.isPlayer && struck) {
          this.hooks.sound("hit");
          this.hooks.shake(0.7);
          this.hooks.haptic(60);
        }
      }
      for (const box of this.boxes.available) {
        if (Math.hypot(box.x - kart.x, box.z - kart.z) > 2.1) continue;
        if (!this.boxes.take(box.slot, box.generation)) continue;
        this.hooks.take({ slot: box.slot, generation: box.generation });
        this.burst(box.x, 1.1, box.z, 0xff4a4a, 8);
        if (kart.startRoll() && kart.isPlayer) this.hooks.sound("pickup");
      }
    }
  }

  private updateItems(deltaTime: number): void {
    for (const kart of this.locals) {
      kart.tickRoll(deltaTime, function chooseItem() {
        return pickItem(Math.random);
      });
      const { brain } = kart;
      if (brain === null || kart.item === null || kart.rolling) continue;
      brain.itemDelay -= deltaTime;
      if (brain.itemDelay > 0) continue;
      this.useItem(kart);
      brain.itemDelay = 1.5 + Math.random() * 4;
    }
  }
}
