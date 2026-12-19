import type { ReadonlyValue } from "../../../../lib/values";
import type { GamePhase, ResultRow } from "./hud-state";
import type { ProjectileLaunch } from "./items";
import type { ModeEvents, ModeFrame, RaceMode } from "./race-mode";
import type { RaceWorld } from "./race-world";

import { racers } from "./characters";
import {
  encodeKart,
  isOwnedBy,
  type BlastMessage,
  type KartSnapshot,
  type KartWire,
} from "./net-messages";
import {
  gridSlot,
  maximumGridSlots,
  worldLapCount,
  worldRoundAt,
  type RoundState,
} from "./round-schedule";
import { WorldNetwork, type NetworkStatus } from "./world-network";

const botTarget = 6;
const staleMilliseconds = 5000;
const sendInterval = 0.1;
const connectTimeout = 8;
const lateJoinSeconds = 12;
const offlineId = "local";

export class WorldRace<World extends RaceWorld> implements RaceMode {
  readonly mode = "world";
  playerId = "";
  private readonly world: ReadonlyValue<World>;
  private readonly events: ModeEvents;
  private readonly network = new WorldNetwork();
  private readonly peers = new Map<string, number>();
  private readonly racerIndex: number;
  private readonly name: string;
  private status: NetworkStatus = "connecting";
  private connectingTime = 0;
  private placedRound = -1;
  private startedRound = -1;
  private resultsRound = -1;
  private lastCountdown = 0;
  private sendTimer = 0;
  private results: readonly ResultRow[] = [];

  constructor(world: ReadonlyValue<World>, events: ModeEvents, racerIndex: number, name: string) {
    this.world = world;
    this.events = events;
    this.racerIndex = racerIndex;
    this.name = name;
    world.clearRacers();
    void this.network.connect({
      onState: (peerId, _time, karts) => {
        this.receiveState(peerId, karts);
      },
      onLaunch: (launch) => {
        if (this.playerId.length > 0) this.world.addProjectile(launch);
      },
      onHit: (projectileId) => {
        this.world.removeProjectile(projectileId);
      },
      onBlast: (blast) => {
        if (this.playerId.length > 0) this.world.applyBlast(blast);
      },
      onPeerLeave: (peerId) => {
        this.peers.delete(peerId);
        this.world.removePeer(peerId);
      },
      onStatus: (status) => {
        this.status = status;
        if (this.playerId.length > 0) return;
        if (status === "online") this.join(this.network.selfId);
        else if (status === "offline") this.join(offlineId);
      },
    });
  }

  private receiveState(peerId: string, karts: readonly KartSnapshot[]): void {
    if (this.playerId.length === 0 || peerId === this.playerId) return;
    const now = performance.now();
    this.peers.set(peerId, now);
    for (const snapshot of karts) {
      if (isOwnedBy(snapshot.id, peerId)) this.world.receiveRemote(peerId, snapshot, now);
    }
  }

  private join(selfId: string): void {
    this.playerId = selfId;
    const round = worldRoundAt(Date.now());
    const lateJoin = round.phase === "racing" && round.raceSeconds < lateJoinSeconds;
    const spawn = gridSlot(maximumGridSlots - 1);
    this.world.addLocal({
      id: selfId,
      name: this.name,
      racerIndex: this.racerIndex,
      brainSeed: null,
      ...spawn,
    });
    if (round.phase === "grid" || lateJoin) this.placeGrid(round.round);
    if (lateJoin) this.startRace(round.round);
  }

  private get isHost(): boolean {
    for (const peerId of this.peers.keys()) if (peerId < this.playerId) return false;
    return true;
  }

  private syncBots(): void {
    const { world } = this;
    const wanted = this.isHost ? Math.max(0, botTarget - 1 - this.peers.size) : 0;
    const bots: string[] = [];
    for (const kart of world.locals) if (kart.brain !== null) bots.push(kart.id);
    for (const id of bots.slice(wanted)) world.removeLocal(id);
    for (let index = bots.length; index < wanted; index += 1) {
      const racerIndex = (this.racerIndex + 1 + index) % racers.length;
      world.addLocal({
        id: `${this.playerId}:bot-${index}`,
        name: racers[racerIndex]?.name ?? "",
        racerIndex,
        brainSeed: (Date.now() % 100_000) + index * 131,
        ...gridSlot(maximumGridSlots - 2 - index),
      });
    }
  }

  private placeGrid(round: number): void {
    const { world } = this;
    this.syncBots();
    const order: string[] = [];
    for (const kart of world.locals) order.push(kart.id);
    for (const kart of world.remotes.values()) order.push(kart.id);
    order.sort();
    for (const kart of world.locals) {
      const slot = gridSlot(Math.min(maximumGridSlots - 1, order.indexOf(kart.id)));
      kart.body.placeAt(slot.x, slot.z, slot.heading);
      kart.racing = false;
      kart.finishTime = 0;
      kart.lastLap = -1;
      kart.wrongWayTime = 0;
      kart.clearItem();
    }
    world.clearProjectiles();
    this.placedRound = round;
    this.results = [];
  }

  private startRace(round: number): void {
    for (const kart of this.world.locals) kart.racing = true;
    this.startedRound = round;
    this.events.go();
  }

  private broadcastState(deltaTime: number): void {
    this.sendTimer -= deltaTime;
    if (this.sendTimer > 0 || this.status !== "online") return;
    this.sendTimer = sendInterval;
    const karts: KartWire[] = [];
    for (const kart of this.world.locals) karts.push(encodeKart(kart.snapshot()));
    this.network.sendState({ time: Date.now(), karts: karts.slice(0, 8) });
  }

  private advanceRound(round: RoundState): void {
    if (round.phase === "grid" && this.placedRound !== round.round) this.placeGrid(round.round);
    const countdown = this.placedRound === round.round ? round.countdown : null;
    if (countdown !== null && countdown !== this.lastCountdown)
      this.events.countdownTick(countdown);
    this.lastCountdown = countdown ?? 0;
    if (
      round.phase === "racing" &&
      this.placedRound === round.round &&
      this.startedRound !== round.round
    ) {
      this.startRace(round.round);
    }
    if (round.phase === "racing" && this.startedRound === round.round) {
      this.world.updateLaps(round.raceSeconds, worldLapCount);
    }
    if (round.phase === "results" && this.resultsRound !== round.round) {
      this.resultsRound = round.round;
      this.results = this.startedRound === round.round ? this.world.results(this.playerId) : [];
    }
  }

  private phaseFor(round: RoundState): GamePhase {
    if (this.playerId.length === 0) return "loading";
    const player = this.world.player;
    if (round.phase === "grid" && this.placedRound === round.round) return "countdown";
    if (round.phase === "results" && this.results.length > 0) return "results";
    if (round.phase === "racing" && player?.racing === true) return "racing";
    return "spectating";
  }

  update(deltaTime: number): ModeFrame {
    const now = Date.now();
    const round = worldRoundAt(now);
    if (this.playerId.length === 0) {
      this.connectingTime += deltaTime;
      if (this.connectingTime > connectTimeout) {
        this.status = "offline";
        this.join(offlineId);
      }
    } else {
      const performanceNow = performance.now();
      for (const [peerId, seen] of this.peers) {
        if (performanceNow - seen > staleMilliseconds) this.peers.delete(peerId);
      }
      this.world.pruneRemotes(performanceNow, staleMilliseconds);
      this.advanceRound(round);
      this.broadcastState(deltaTime);
    }
    this.world.updateRanking();
    const phase = this.phaseFor(round);
    const player = this.world.player;
    const playerRacing = player?.racing === true && this.startedRound === round.round;
    return {
      phase,
      frozen: phase === "loading" || phase === "countdown",
      countdown: phase === "countdown" ? round.countdown : null,
      nextRaceSeconds:
        phase === "spectating" || phase === "results" ? round.secondsUntilNextRace : null,
      raceSeconds: playerRacing
        ? player.finishTime > 0
          ? player.finishTime
          : round.raceSeconds
        : null,
      lapCount: worldLapCount,
      results: this.results,
      onlineCount: this.status === "online" ? 1 + this.peers.size : 0,
      networkStatus: this.status,
      worldSeconds: (now / 1000) % 86_400,
    };
  }

  broadcastLaunch(launch: ProjectileLaunch): void {
    this.network.sendLaunch(launch);
  }

  broadcastHit(projectileId: string): void {
    this.network.sendHit(projectileId);
  }

  broadcastBlast(blast: BlastMessage): void {
    this.network.sendBlast(blast);
  }

  dispose(): void {
    this.network.leave();
    this.world.clearRacers();
  }
}
