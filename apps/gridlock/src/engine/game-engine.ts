import type { Texture } from "three";

import type { ReadonlyValue } from "../lib/values";
import type { CityMap } from "../map/city-map";
import type { DetailLayer } from "./detail-layer";

import { ownKeys } from "../lib/values";
import { ChaseCamera } from "./chase-camera";
import { buildCity } from "./city-scene";
import { GameAudio } from "./game-audio";
import { GameInput } from "./game-input";
import { initialHudState, type HudMessage, type HudState, type LeaderRow } from "./hud-state";
import { baseTopSpeed, chargeTier, idleControls } from "./kart-physics";
import { sanitizeName } from "./net-messages";
import { Radar } from "./radar";
import { RenderPipeline, type QualityLevel } from "./render-pipeline";
import { WorldSession } from "./world-session";
import { WorldSimulation } from "./world-simulation";

export interface EngineSettings {
  readonly racerIndex: number;
  readonly name: string;
  readonly quality: QualityLevel;
}

const qualitySteps: readonly QualityLevel[] = ["high", "medium", "low"];
const slowFrameSeconds = 1 / 38;
const leaderCount = 3;
const detailRanges: Readonly<Record<QualityLevel, number>> = { high: 420, medium: 320, low: 230 };

function worldClockSeconds(): number {
  return Date.now() / 1000;
}

export class GridlockEngine<Canvas extends HTMLCanvasElement> {
  readonly input = new GameInput();
  private readonly pipeline: RenderPipeline<Canvas>;
  private readonly world: WorldSimulation;
  private readonly audio = new GameAudio();
  private readonly chase: ChaseCamera;
  private readonly map: CityMap;
  private readonly animatedTextures: readonly Texture[];
  private readonly details: DetailLayer;
  private readonly listeners = new Set<() => void>();
  private hud: HudState;
  private session: WorldSession<WorldSimulation> | null = null;
  private racerIndex: number;
  private name: string;
  private quality: QualityLevel;
  private paused = false;
  private frameHandle = 0;
  private lastFrame = 0;
  private time = 0;
  private pendingMessage: HudMessage | null = null;
  private messageId = 0;
  private slowTime = 0;
  private sampleTime = 0;
  private radar: Radar<HTMLCanvasElement> | null = null;
  private width = 1;
  private height = 1;

  constructor(canvas: ReadonlyValue<Canvas>, settings: EngineSettings, map: CityMap) {
    this.map = map;
    this.chase = new ChaseCamera(map);
    this.racerIndex = settings.racerIndex;
    this.name = sanitizeName(settings.name);
    this.quality = settings.quality;
    this.pipeline = new RenderPipeline(canvas, settings.quality);
    const { scene } = this.pipeline;
    const city = buildCity(scene, map, { shadows: this.pipeline.quality.shadows });
    this.animatedTextures = city.animatedTextures;
    this.details = city.details;
    this.world = new WorldSimulation(
      scene,
      map,
      {
        launch: (launch) => {
          this.session?.broadcastLaunch(launch);
        },
        hit: (hit) => {
          this.session?.broadcastHit(hit);
        },
        blast: (blast) => {
          this.session?.broadcastBlast(blast);
        },
        take: (take) => {
          this.session?.broadcastTake(take);
        },
        sound: (effect) => {
          this.audio.play(effect);
        },
        message: (message) => {
          this.showMessage(message);
        },
        shake: (amount) => {
          this.chase.shake(amount);
        },
        haptic: (duration) => {
          if (this.input.usesTouch && typeof navigator.vibrate === "function")
            navigator.vibrate(duration);
        },
      },
      this.pipeline.quality.particleLimit,
      city.steamVents,
      worldClockSeconds(),
    );
    this.hud = { ...initialHudState, phase: "menu", quality: settings.quality };
    this.input.attach();
    this.lastFrame = performance.now();
    this.frameHandle = requestAnimationFrame(this.frame);
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  readonly getSnapshot = (): HudState => this.hud;

  readonly attachRadar = <RadarCanvas extends HTMLCanvasElement>(
    canvas: ReadonlyValue<RadarCanvas> | null,
  ): void => {
    this.radar = canvas === null ? null : new Radar(canvas, this.map);
  };

  setRacer(racerIndex: number): void {
    this.racerIndex = racerIndex;
  }

  setName(name: string): void {
    this.name = sanitizeName(name);
  }

  setMuted(muted: boolean): void {
    this.audio.setMuted(muted);
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.input.enabled = !paused && this.session !== null;
  }

  start(): void {
    this.audio.unlock();
    this.session?.dispose();
    this.session = new WorldSession(this.world, this.racerIndex, this.name, () => {
      this.audio.play("go");
      this.showMessage("go");
      this.chase.reset();
    });
    this.paused = false;
    this.input.enabled = true;
    this.chase.reset();
    this.publish({ ...this.hud, phase: "loading", score: 0, leaders: [] });
  }

  leave(): void {
    this.session?.dispose();
    this.session = null;
    this.paused = false;
    this.input.enabled = false;
    this.audio.setEngine(0, false, false);
    this.publish({
      ...initialHudState,
      phase: "menu",
      quality: this.quality,
      messageId: this.messageId,
    });
  }

  resize(width: number, height: number): void {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.pipeline.resize(this.width, this.height);
  }

  dispose(): void {
    cancelAnimationFrame(this.frameHandle);
    this.session?.dispose();
    this.session = null;
    this.input.detach();
    this.audio.dispose();
    this.pipeline.dispose();
    this.listeners.clear();
  }

  private showMessage(message: HudMessage): void {
    this.pendingMessage = message;
    this.messageId += 1;
  }

  private publish(next: HudState): void {
    this.hud = next;
    for (const listener of this.listeners) listener();
  }

  private readonly frame = (now: number): void => {
    this.frameHandle = requestAnimationFrame(this.frame);
    const frameSeconds = Math.max(0, (now - this.lastFrame) / 1000);
    const deltaTime = Math.min(0.05, frameSeconds);
    this.lastFrame = now;
    this.time += deltaTime;
    this.tick(deltaTime);
    this.adaptQuality(Math.min(1, frameSeconds));
  };

  private tick(deltaTime: number): void {
    for (const texture of this.animatedTextures)
      texture.offset.x = (texture.offset.x + deltaTime * 0.04) % 1;
    const portrait = this.height > this.width;
    const { session } = this;
    session?.update(deltaTime);
    const player = this.world.player;
    const controls = this.input.read(deltaTime);
    if (player !== undefined && !this.paused && this.input.consumeItemRequest())
      this.world.useItem(player);
    this.world.step(
      deltaTime,
      worldClockSeconds(),
      this.paused ? idleControls : controls,
      this.time,
    );
    if (player === undefined) {
      const orbit = this.chase.orbit(this.time, portrait);
      this.pipeline.setView(orbit);
      this.details.update(orbit.x, orbit.z, detailRanges[this.quality] * 1.6);
      this.world.setViewpoint(orbit.targetX, orbit.targetZ);
      this.pipeline.followShadows(-300, 150);
    } else {
      const speedRatio = Math.min(1.3, Math.max(0, player.body.forwardSpeed / baseTopSpeed));
      const view = this.chase.follow(
        { pose: player.pose, lookBack: this.input.lookingBack, speedRatio, portrait },
        deltaTime,
      );
      this.pipeline.setView(view);
      this.details.update(view.x, view.z, detailRanges[this.quality]);
      this.world.setViewpoint(view.x, view.z);
      this.world.updateNameTags(view.x, view.z);
      this.pipeline.followShadows(player.x, player.z);
      this.audio.setEngine(player.body.forwardSpeed, player.body.boostTime > 0, !this.paused);
      this.updateRadar(player.x, player.z, player.heading);
    }
    this.pipeline.render();
    if (session === null) return;
    const message = this.pendingMessage ?? this.hud.message;
    this.pendingMessage = null;
    const next: HudState = {
      phase: session.joined ? "driving" : "loading",
      item: player?.item ?? null,
      itemCount: player?.itemCount ?? 0,
      rolling: player?.rolling ?? false,
      message,
      messageId: this.messageId,
      onlineCount: session.onlineCount,
      networkStatus: session.networkStatus,
      score: player?.score ?? 0,
      leaders: stableLeaders(this.hud.leaders, this.world.leaders(session.playerId, leaderCount)),
      chargeTier: player?.body.drifting === true ? chargeTier(player.body.driftCharge) : 0,
      boosting: player !== undefined && player.body.boostTime > 0,
      quality: this.quality,
    };
    if (!sameHud(this.hud, next)) this.publish(next);
  }

  private updateRadar(x: number, z: number, heading: number): void {
    this.radar?.draw({ x, z, heading }, this.world.radarBlips());
  }

  private adaptQuality(frameSeconds: number): void {
    if (this.session === null || this.paused || document.hidden) return;
    this.sampleTime += frameSeconds;
    if (frameSeconds > slowFrameSeconds) this.slowTime += frameSeconds;
    if (this.sampleTime < 4) return;
    const slowShare = this.slowTime / this.sampleTime;
    this.sampleTime = 0;
    this.slowTime = 0;
    if (slowShare < 0.5) return;
    const nextQuality = qualitySteps[qualitySteps.indexOf(this.quality) + 1];
    if (nextQuality === undefined) return;
    this.quality = nextQuality;
    this.pipeline.setQuality(nextQuality);
  }
}

function sameHud(current: HudState, next: HudState): boolean {
  for (const key of ownKeys(next)) {
    if (current[key] !== next[key]) return false;
  }
  return true;
}

function sameLeader(first: LeaderRow | undefined, second: LeaderRow | undefined): boolean {
  return (
    first !== undefined &&
    second !== undefined &&
    first.id === second.id &&
    first.name === second.name &&
    first.score === second.score &&
    first.isPlayer === second.isPlayer
  );
}

function stableLeaders(
  current: readonly LeaderRow[],
  next: readonly LeaderRow[],
): readonly LeaderRow[] {
  if (current.length !== next.length) return next;
  for (let index = 0; index < next.length; index += 1) {
    if (!sameLeader(current[index], next[index])) return next;
  }
  return current;
}
