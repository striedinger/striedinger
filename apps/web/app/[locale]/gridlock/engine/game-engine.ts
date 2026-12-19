import type { Texture } from "three";

import type { ReadonlyValue } from "../../../../lib/values";
import type { RaceMode } from "./race-mode";

import { ownKeys } from "../../../../lib/values";
import { ChaseCamera } from "./chase-camera";
import { buildCity } from "./city-scene";
import { GameAudio } from "./game-audio";
import { GameInput } from "./game-input";
import { initialHudState, type GameMode, type HudMessage, type HudState } from "./hud-state";
import { baseTopSpeed, chargeTier, idleControls } from "./kart-physics";
import { sanitizeName } from "./net-messages";
import { RaceWorld } from "./race-world";
import { RenderPipeline, type QualityLevel } from "./render-pipeline";
import { displayLap } from "./round-schedule";
import { SoloRace } from "./solo-race";
import { WorldRace } from "./world-race";

export interface EngineSettings {
  readonly racerIndex: number;
  readonly name: string;
  readonly quality: QualityLevel;
}

const qualitySteps: readonly QualityLevel[] = ["high", "medium", "low"];
const slowFrameSeconds = 1 / 38;

export class GridlockEngine<Canvas extends HTMLCanvasElement> {
  readonly input = new GameInput();
  private readonly pipeline: RenderPipeline<Canvas>;
  private readonly world: RaceWorld;
  private readonly audio = new GameAudio();
  private readonly chase = new ChaseCamera();
  private readonly animatedTextures: readonly Texture[];
  private readonly listeners = new Set<() => void>();
  private hud: HudState;
  private race: RaceMode | null = null;
  private racerIndex: number;
  private name: string;
  private quality: QualityLevel;
  private paused = false;
  private frameHandle = 0;
  private lastFrame = 0;
  private time = 0;
  private raceSeconds: number | null = null;
  private pendingMessage: HudMessage | null = null;
  private messageId = 0;
  private slowTime = 0;
  private sampleTime = 0;
  private width = 1;
  private height = 1;

  constructor(canvas: ReadonlyValue<Canvas>, settings: EngineSettings) {
    this.racerIndex = settings.racerIndex;
    this.name = sanitizeName(settings.name);
    this.quality = settings.quality;
    this.pipeline = new RenderPipeline(canvas, settings.quality);
    const { scene } = this.pipeline;
    const city = buildCity(scene, { shadows: this.pipeline.quality.shadows });
    this.animatedTextures = city.animatedTextures;
    this.world = new RaceWorld(
      scene,
      {
        launch: (launch) => {
          this.race?.broadcastLaunch(launch);
        },
        hit: (projectileId) => {
          this.race?.broadcastHit(projectileId);
        },
        blast: (blast) => {
          this.race?.broadcastBlast(blast);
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

  get raceClock(): number | null {
    return this.raceSeconds;
  }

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
    this.input.enabled = !paused && this.race !== null;
  }

  start(mode: GameMode): void {
    this.audio.unlock();
    this.race?.dispose();
    const events = {
      countdownTick: () => {
        this.audio.play("beep");
      },
      go: () => {
        this.audio.play("go");
        this.showMessage("go");
      },
    };
    this.race =
      mode === "solo"
        ? new SoloRace(this.world, events, this.racerIndex, this.name)
        : new WorldRace(this.world, events, this.racerIndex, this.name);
    this.paused = false;
    this.input.enabled = true;
    this.chase.reset();
    this.publish({
      ...this.hud,
      mode,
      phase: mode === "solo" ? "countdown" : "loading",
      results: [],
    });
  }

  leave(): void {
    this.race?.dispose();
    this.race = null;
    this.paused = false;
    this.input.enabled = false;
    this.raceSeconds = null;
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
    this.race?.dispose();
    this.race = null;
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
    const { race } = this;
    if (race === null) {
      this.world.step(deltaTime, this.time, idleControls, true, this.time);
      this.pipeline.setView(this.chase.orbit(this.time, portrait));
      this.pipeline.followShadows(90, -150);
      this.pipeline.render();
      return;
    }
    const frame = race.update(deltaTime, this.paused);
    const controls = this.input.read(deltaTime);
    const player = this.world.player;
    if (player !== undefined && !frame.frozen && this.input.consumeItemRequest())
      this.world.useItem(player);
    this.world.step(deltaTime, frame.worldSeconds, controls, frame.frozen, this.time);
    if (!frame.frozen) this.world.updateWrongWay(deltaTime);
    this.raceSeconds = frame.raceSeconds;
    if (player === undefined) {
      this.pipeline.setView(this.chase.orbit(this.time, portrait));
      this.pipeline.followShadows(90, -150);
    } else {
      const speedRatio = Math.min(1.3, Math.max(0, player.body.forwardSpeed / baseTopSpeed));
      const view = this.chase.follow(
        { pose: player.pose, lookBack: this.input.lookingBack, speedRatio, portrait },
        deltaTime,
      );
      this.pipeline.setView(view);
      this.world.updateNameTags(view.x, view.z);
      this.pipeline.followShadows(player.x, player.z);
      this.audio.setEngine(player.body.forwardSpeed, player.body.boostTime > 0, !this.paused);
    }
    this.pipeline.render();
    const message = this.pendingMessage ?? this.hud.message;
    this.pendingMessage = null;
    const next: HudState = {
      phase: frame.phase,
      mode: race.mode,
      position: player === undefined ? 1 : this.world.rankOf(player.id) + 1,
      racerCount: Math.max(1, this.world.ranking.length),
      lap: player === undefined ? 1 : displayLap(player.lap, frame.lapCount),
      lapCount: frame.lapCount,
      item: player?.item ?? null,
      itemCount: player?.itemCount ?? 0,
      rolling: player?.rolling ?? false,
      message,
      messageId: this.messageId,
      countdown: frame.countdown,
      nextRaceSeconds: frame.nextRaceSeconds === null ? null : Math.ceil(frame.nextRaceSeconds),
      onlineCount: frame.onlineCount,
      networkStatus: frame.networkStatus,
      results: frame.results,
      chargeTier: player?.body.drifting === true ? chargeTier(player.body.driftCharge) : 0,
      boosting: player !== undefined && player.body.boostTime > 0,
      quality: this.quality,
    };
    if (!sameHud(this.hud, next)) this.publish(next);
  }

  private adaptQuality(frameSeconds: number): void {
    if (this.race === null || this.paused || document.hidden) return;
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
