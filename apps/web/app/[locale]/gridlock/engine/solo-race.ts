import type { ReadonlyValue } from "../../../../lib/values";
import type { ResultRow } from "./hud-state";
import type { ModeEvents, ModeFrame, RaceMode } from "./race-mode";
import type { RaceWorld } from "./race-world";

import { racers } from "./characters";
import { countdownSeconds, gridSlot, soloLapCount } from "./round-schedule";

const playerId = "player";
const resultsDelay = 9;
const playerSlot = 7;

export class SoloRace<World extends RaceWorld> implements RaceMode {
  readonly mode = "solo";
  readonly playerId = playerId;
  private readonly world: ReadonlyValue<World>;
  private readonly events: ModeEvents;
  private clock = -countdownSeconds - 0.6;
  private lastCountdown = 0;
  private finishedClock: number | null = null;
  private results: readonly ResultRow[] = [];

  constructor(world: ReadonlyValue<World>, events: ModeEvents, racerIndex: number, name: string) {
    this.world = world;
    this.events = events;
    world.clearRacers();
    const botRacers = racers.map((_, index) => index).filter((index) => index !== racerIndex);
    let botIndex = 0;
    for (let slot = 0; slot < 8; slot += 1) {
      const position = gridSlot(slot);
      if (slot === playerSlot) {
        world.addLocal({ id: playerId, name, racerIndex, brainSeed: null, ...position });
        continue;
      }
      const botRacer = botRacers[botIndex % botRacers.length] ?? 0;
      world.addLocal({
        id: `bot-${slot}`,
        name: racers[botRacer]?.name ?? "",
        racerIndex: botRacer,
        brainSeed: slot * 7919 + 17,
        ...position,
      });
      botIndex += 1;
    }
  }

  update(deltaTime: number, paused: boolean): ModeFrame {
    if (!paused) this.clock += deltaTime;
    const { world } = this;
    if (this.clock < 0) {
      const countdown = Math.ceil(-this.clock);
      if (countdown <= countdownSeconds && countdown !== this.lastCountdown) {
        this.lastCountdown = countdown;
        this.events.countdownTick(countdown);
      }
    } else if (this.lastCountdown !== 0) {
      this.lastCountdown = 0;
      for (const kart of world.locals) kart.racing = true;
      this.events.go();
    }
    const racing = this.clock >= 0;
    if (racing) world.updateLaps(this.clock, soloLapCount);
    world.updateRanking();
    const player = world.player;
    if (player !== undefined && player.finishTime > 0 && this.finishedClock === null)
      this.finishedClock = this.clock;
    let everyoneDone = true;
    for (const kart of world.locals) if (kart.finishTime <= 0) everyoneDone = false;
    const showResults =
      this.finishedClock !== null &&
      (everyoneDone || this.clock - this.finishedClock > resultsDelay);
    if (showResults && this.results.length === 0) this.results = world.results(playerId);
    const countdownValue = Math.ceil(-this.clock);
    return {
      phase: showResults ? "results" : racing ? "racing" : "countdown",
      frozen: paused || !racing,
      countdown: !racing && countdownValue <= countdownSeconds ? countdownValue : null,
      nextRaceSeconds: null,
      raceSeconds: racing
        ? player !== undefined && player.finishTime > 0
          ? player.finishTime
          : this.clock
        : null,
      lapCount: soloLapCount,
      results: this.results,
      onlineCount: 0,
      networkStatus: "offline",
      worldSeconds: this.clock,
    };
  }

  broadcastLaunch(): void {}

  broadcastHit(): void {}

  broadcastBlast(): void {}

  dispose(): void {
    this.world.clearRacers();
  }
}
