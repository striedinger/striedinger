import type { Group } from "three";

import type { ReadonlyValue } from "../../../../lib/values";
import type { SoundEffect } from "./game-audio";
import type { HudMessage, ResultRow } from "./hud-state";
import type { BlastMessage, KartSnapshot } from "./net-messages";
import type { SceneTarget } from "./scene-target";

import { chargeColor, ParticleSystem, SkidMarks, sparkColors } from "./effects";
import { pickItem, ProjectileBody, type ProjectileLaunch } from "./items";
import { LocalKart, RemoteKart, type RacerView } from "./kart-entity";
import {
  chargeTier,
  idleControls,
  kartRadius,
  type KartControls,
  type KartStepEvents,
} from "./kart-physics";
import { routePointAt, routeSegmentAt } from "./track";
import { AppleField, createGatorModel, createProjectileModel, TrafficFleet } from "./world-objects";

const physicsStep = 1 / 120;

export interface RaceWorldHooks {
  readonly launch: (launch: ProjectileLaunch) => void;
  readonly hit: (projectileId: string) => void;
  readonly blast: (blast: BlastMessage) => void;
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

export class RaceWorld {
  readonly locals: LocalKart[] = [];
  readonly remotes = new Map<string, RemoteKart>();
  readonly particles: ParticleSystem;
  private readonly skids: SkidMarks;
  private readonly apples: AppleField;
  private readonly traffic: TrafficFleet;
  private readonly projectiles = new Map<string, ActiveProjectile>();
  private readonly gatorModel: Group;
  private gator: PendingGator | null = null;
  private readonly scene: SceneTarget;
  private readonly hooks: RaceWorldHooks;
  private readonly steamVents: readonly (readonly [number, number])[];
  private accumulator = 0;
  private projectileCounter = 0;
  ranking: RacerView[] = [];

  constructor(
    scene: SceneTarget,
    hooks: RaceWorldHooks,
    particleLimit: number,
    steamVents: readonly (readonly [number, number])[],
  ) {
    this.scene = scene;
    this.hooks = hooks;
    this.steamVents = steamVents;
    this.particles = new ParticleSystem(scene, particleLimit);
    this.skids = new SkidMarks(scene, 700);
    this.apples = new AppleField(scene);
    this.traffic = new TrafficFleet(scene);
    this.gatorModel = createGatorModel();
    scene.add(this.gatorModel);
  }

  get player(): LocalKart | undefined {
    for (const kart of this.locals) if (kart.isPlayer) return kart;
    return undefined;
  }

  private findLocal(id: string): LocalKart | undefined {
    for (const kart of this.locals) if (kart.id === id) return kart;
    return undefined;
  }

  addLocal(options: ConstructorParameters<typeof LocalKart>[1]): LocalKart {
    const kart = new LocalKart(this.scene, options);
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

  updateRanking(): void {
    const racers: RacerView[] = [];
    for (const racer of this.locals) if (racer.racing) racers.push(racer);
    for (const racer of this.remotes.values()) if (racer.racing) racers.push(racer);
    racers.sort(function compare(first, second) {
      const firstDone = first.finishTime > 0;
      const secondDone = second.finishTime > 0;
      if (firstDone && secondDone) return first.finishTime - second.finishTime;
      if (firstDone !== secondDone) return firstDone ? -1 : 1;
      return second.progressTotal - first.progressTotal;
    });
    this.ranking = racers;
  }

  updateLaps(raceSeconds: number, lapCount: number): void {
    for (const kart of this.locals) {
      if (!kart.racing || kart.finishTime > 0) continue;
      const { lap } = kart;
      if (lap >= lapCount) {
        kart.finishTime = Math.max(0.01, raceSeconds);
        if (kart.isPlayer) {
          this.hooks.message("finish");
          this.hooks.sound("finish");
          this.hooks.haptic(120);
        }
        continue;
      }
      if (kart.isPlayer && lap > kart.lastLap && lap >= 1) {
        this.hooks.message(lap === lapCount - 1 ? "final-lap" : "lap");
        this.hooks.sound("lap");
      }
      kart.lastLap = Math.max(kart.lastLap, lap);
    }
  }

  updateWrongWay(deltaTime: number): void {
    const kart = this.player;
    if (kart === undefined || !kart.racing || kart.finishTime > 0) return;
    const segment = routeSegmentAt(kart.body.progress.segmentIndex);
    const alignment =
      Math.sin(kart.heading) * segment.directionX + Math.cos(kart.heading) * segment.directionZ;
    kart.wrongWayTime =
      alignment < -0.35 && Math.abs(kart.body.forwardSpeed) > 6 ? kart.wrongWayTime + deltaTime : 0;
    if (kart.wrongWayTime > 1.2) {
      kart.wrongWayTime = -1.8;
      this.hooks.message("wrong-way");
    }
  }

  results(playerId: string): ResultRow[] {
    return this.ranking.map(function toRow(racer, index) {
      return {
        id: racer.id,
        name: racer.name,
        racerIndex: racer.racerIndex,
        place: index + 1,
        time: racer.finishTime > 0 ? racer.finishTime : null,
        isPlayer: racer.id === playerId,
      };
    });
  }

  clearRacers(): void {
    for (const kart of this.locals) kart.visual.dispose(this.scene);
    this.locals.length = 0;
    for (const kart of this.remotes.values()) kart.visual.dispose(this.scene);
    this.remotes.clear();
    this.ranking = [];
    this.clearProjectiles();
  }

  rankOf(id: string): number {
    for (let index = 0; index < this.ranking.length; index += 1)
      if (this.ranking[index]?.id === id) return index;
    return this.ranking.length;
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
      let playerHit = false;
      for (const kart of this.locals) {
        if (kart.id === blast.sourceId || kart.body.starTime > 0) continue;
        kart.body.shrinkTime = 4;
        kart.body.hit(0.9);
        if (kart.isPlayer) playerHit = true;
      }
      this.hooks.sound("blackout");
      if (playerHit) this.hooks.message("blackout");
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
      const ahead = this.ranking[this.rankOf(kart.id) - 1];
      const launch: ProjectileLaunch = {
        id,
        kind: item,
        ownerId: kart.id,
        x: body.x + forwardX * (behind ? -3.8 : 3.6),
        z: body.z + forwardZ * (behind ? -3.8 : 3.6),
        directionX: forwardX,
        directionZ: forwardZ,
        speed: behind ? 0 : Math.max(item === "hubcap" ? 95 : 88, body.forwardSpeed + 30),
        targetId: item === "pigeon" && ahead !== undefined ? ahead.id : null,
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
    const leader = this.ranking[0];
    const target = leader?.id === kart.id ? this.ranking[1] : leader;
    if (target === undefined) return;
    const blast: BlastMessage = { kind: "gator", sourceId: kart.id, targetId: target.id };
    this.applyBlast(blast);
    this.hooks.blast(blast);
  }

  step(
    deltaTime: number,
    worldSeconds: number,
    playerControls: KartControls,
    frozen: boolean,
    time: number,
  ): void {
    this.traffic.update(worldSeconds);
    this.apples.animate(deltaTime, time);
    this.accumulator = Math.min(0.1, this.accumulator + deltaTime);
    while (this.accumulator >= physicsStep) {
      this.accumulator -= physicsStep;
      if (!frozen) this.fixedStep(playerControls);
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
        kart.brain === null
          ? kart.finishTime > 0
            ? idleControls
            : playerControls
          : kart.brain.think(kart.body, hazards, physicsStep, kart.racing);
      if (kart.brain?.stuck === true) {
        const point = routePointAt(kart.body.progress.distance + 6);
        kart.body.placeAt(point.x, point.z, Math.atan2(point.directionX, point.directionZ));
        kart.brain.clearStuck();
      }
      const events = kart.body.step(controls, physicsStep);
      this.handleStepEvents(kart, events);
    }
  }

  private handleStepEvents<Kart extends LocalKart>(
    kart: ReadonlyValue<Kart>,
    events: KartStepEvents,
  ): void {
    const { body } = kart;
    if (events.wallImpact > 14) {
      this.burst(
        body.x + Math.sin(body.heading) * 1.8,
        0.8,
        body.z + Math.cos(body.heading) * 1.8,
        sparkColors.gold,
        Math.min(14, Math.floor(events.wallImpact / 3)),
      );
      if (kart.isPlayer) {
        this.hooks.sound("bump");
        this.hooks.shake(Math.min(1, events.wallImpact / 40));
        if (events.wallImpact > 30) this.hooks.haptic(25);
      }
    }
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
          body.x - forwardX * 1.15 + rightX * side * 1.3,
          body.z - forwardZ * 1.15 + rightZ * side * 1.3,
          Math.atan2(body.velocityX, body.velocityZ),
          Math.hypot(body.velocityX, body.velocityZ) / 60,
        );
      }
      if (Math.random() < 0.5) {
        this.particles.emit({
          x: body.x - forwardX * 1.8,
          y: 0.4,
          z: body.z - forwardZ * 1.8,
          color: 0xdddddd,
          size: 1.1,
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
          x: body.x - forwardX * 1.5 + rightX * side * 1.25,
          y: 0.35,
          z: body.z - forwardZ * 1.5 + rightZ * side * 1.25,
          color: tier,
          size: 0.55,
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
        x: body.x - forwardX * 2.8,
        y: 0.85,
        z: body.z - forwardZ * 2.8,
        color: body.starTime > 0 ? sparkColors.gold : 0xff8a2a,
        size: 0.9,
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
        y: 1.6,
        z: body.z,
        color: 0xffffff,
        size: 1.3,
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
      const bounced = body.step(deltaTime, target ?? null);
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
        if (Math.hypot(other.body.x - projectile.body.x, other.body.z - projectile.body.z) < 2.2) {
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
          kart.body.hit(1.8);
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

  private interact(): void {
    const everyone: RacerView[] = [...this.locals, ...this.remotes.values()];
    for (const kart of this.locals) {
      const { body } = kart;
      for (const other of everyone) {
        if (other.id === kart.id) continue;
        const deltaX = kart.x - other.x;
        const deltaZ = kart.z - other.z;
        const distance = Math.hypot(deltaX, deltaZ);
        const minimum = kartRadius * 2;
        if (distance >= minimum || distance === 0) continue;
        const normalX = deltaX / distance;
        const normalZ = deltaZ / distance;
        const overlap = minimum - distance;
        const share = other.isLocal ? 0.5 : 1;
        body.x += normalX * overlap * share;
        body.z += normalZ * overlap * share;
        const closing = -(body.velocityX * normalX + body.velocityZ * normalZ);
        if (closing > 0) body.push(normalX * closing * 0.6, normalZ * closing * 0.6);
        if (other.starActive && body.starTime <= 0 && body.hit(1)) {
          if (kart.isPlayer) this.hooks.sound("hit");
        } else if (kart.isPlayer && closing > 6) {
          this.hooks.sound("bump");
          this.hooks.shake(0.3);
        }
      }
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
        this.hooks.hit(id);
        if (kart.isPlayer && struck) {
          this.hooks.sound("hit");
          this.hooks.shake(0.7);
          this.hooks.haptic(60);
        }
      }
      for (const cab of this.traffic.cabs) {
        for (const offset of [-1.7, 1.7]) {
          if (Math.hypot(cab.x + offset - kart.x, cab.z - kart.z) > 3.5) continue;
          const away = Math.hypot(kart.x - cab.x, kart.z - cab.z) || 1;
          body.x += ((kart.x - cab.x) / away) * 0.9;
          body.z += ((kart.z - cab.z) / away) * 0.9;
          if (body.starTime > 0) continue;
          if (body.hit(1.1) && kart.isPlayer) {
            this.hooks.sound("hit");
            this.hooks.shake(0.8);
            this.hooks.haptic(60);
          }
        }
      }
      for (const apple of this.apples.boxes) {
        if (apple.cooldown > 0 || Math.hypot(apple.x - kart.x, apple.z - kart.z) > 2.9) continue;
        apple.cooldown = 2.5;
        this.burst(apple.x, 1.7, apple.z, 0xff4a4a, 8);
        if (kart.startRoll() && kart.isPlayer) this.hooks.sound("pickup");
      }
    }
  }

  private updateItems(deltaTime: number): void {
    for (const kart of this.locals) {
      const rank = this.rankOf(kart.id);
      const count = Math.max(1, this.ranking.length);
      kart.tickRoll(deltaTime, function chooseItem() {
        return pickItem(rank, count, Math.random);
      });
      const { brain } = kart;
      if (brain === null || kart.item === null || kart.rolling || !kart.racing) continue;
      brain.itemDelay -= deltaTime;
      if (brain.itemDelay > 0) continue;
      const segment = routeSegmentAt(kart.body.progress.segmentIndex);
      const remaining = segment.startDistance + segment.length - kart.body.progress.distance;
      if ((kart.item === "espresso" || kart.item === "triple") && remaining < 60) continue;
      this.useItem(kart);
      brain.itemDelay = 0.8 + Math.random() * 3;
    }
  }
}
