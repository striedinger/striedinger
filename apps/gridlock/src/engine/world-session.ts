import type { ReadonlyValue } from "../lib/values";
import type { ProjectileLaunch } from "./items";
import type { WorldSimulation } from "./world-simulation";

import { racers } from "./characters";
import {
  encodeKart,
  isOwnedBy,
  type BlastMessage,
  type HitMessage,
  type KartSnapshot,
  type KartWire,
  type TakeMessage,
} from "./net-messages";
import { WorldNetwork, type NetworkStatus } from "./world-network";

const onlineKartTarget = 6;
const offlineBotCount = 7;
const staleMilliseconds = 5000;
const sendInterval = 0.1;
const connectTimeout = 8;
const offlineId = "local";

export class WorldSession<World extends WorldSimulation> {
  playerId = "";
  private readonly world: ReadonlyValue<World>;
  private readonly network = new WorldNetwork();
  private readonly peers = new Map<string, number>();
  private readonly racerIndex: number;
  private readonly name: string;
  private readonly onJoin: () => void;
  private status: NetworkStatus = "connecting";
  private connectingTime = 0;
  private sendTimer = 0;
  private botCounter = 0;

  constructor(world: ReadonlyValue<World>, racerIndex: number, name: string, onJoin: () => void) {
    this.world = world;
    this.racerIndex = racerIndex;
    this.name = name;
    this.onJoin = onJoin;
    world.clearRacers();
    void this.network.connect({
      onState: (peerId, _time, karts) => {
        this.receiveState(peerId, karts);
      },
      onLaunch: (launch) => {
        if (this.joined) this.world.addProjectile(launch);
      },
      onHit: (hit) => {
        if (this.joined) this.world.receiveHit(hit);
      },
      onBlast: (blast) => {
        if (this.joined) this.world.applyBlast(blast);
      },
      onTake: (take) => {
        this.world.receiveTake(take);
      },
      onPeerLeave: (peerId) => {
        this.peers.delete(peerId);
        this.world.removePeer(peerId);
      },
      onStatus: (status) => {
        this.status = status;
        if (this.joined) return;
        if (status === "online") this.join(this.network.selfId);
        else if (status === "offline") this.join(offlineId);
      },
    });
  }

  get joined(): boolean {
    return this.playerId.length > 0;
  }

  get networkStatus(): NetworkStatus {
    return this.status;
  }

  get onlineCount(): number {
    return this.status === "online" ? 1 + this.peers.size : 0;
  }

  private receiveState(peerId: string, karts: readonly KartSnapshot[]): void {
    if (!this.joined || peerId === this.playerId) return;
    const now = performance.now();
    this.peers.set(peerId, now);
    for (const snapshot of karts) {
      if (isOwnedBy(snapshot.id, peerId)) this.world.receiveRemote(peerId, snapshot, now);
    }
  }

  private join(selfId: string): void {
    this.playerId = selfId;
    this.world.addLocal({
      id: selfId,
      name: this.name,
      racerIndex: this.racerIndex,
      brainSeed: null,
    });
    this.syncBots();
    this.onJoin();
  }

  private get isHost(): boolean {
    for (const peerId of this.peers.keys()) if (peerId < this.playerId) return false;
    return true;
  }

  private get wantedBots(): number {
    if (this.status !== "online") return offlineBotCount;
    return this.isHost ? Math.max(0, onlineKartTarget - 1 - this.peers.size) : 0;
  }

  private syncBots(): void {
    const { world } = this;
    const wanted = this.wantedBots;
    const bots: string[] = [];
    for (const kart of world.locals) if (kart.brain !== null) bots.push(kart.id);
    for (const id of bots.slice(wanted)) world.removeLocal(id);
    for (let index = bots.length; index < wanted; index += 1) {
      this.botCounter += 1;
      const racerIndex = (this.racerIndex + this.botCounter) % racers.length;
      world.addLocal({
        id: `${this.playerId}:bot-${this.botCounter}`,
        name: racers[racerIndex]?.name ?? "",
        racerIndex,
        brainSeed: (Date.now() % 100_000) + this.botCounter * 131,
      });
    }
  }

  private broadcastState(deltaTime: number): void {
    this.sendTimer -= deltaTime;
    if (this.sendTimer > 0 || this.status !== "online") return;
    this.sendTimer = sendInterval;
    const karts: KartWire[] = [];
    for (const kart of this.world.locals) karts.push(encodeKart(kart.snapshot()));
    this.network.sendState({ time: Date.now(), karts: karts.slice(0, 8) });
  }

  update(deltaTime: number): void {
    if (!this.joined) {
      this.connectingTime += deltaTime;
      if (this.connectingTime > connectTimeout) {
        this.status = "offline";
        this.join(offlineId);
      }
      return;
    }
    const now = performance.now();
    for (const [peerId, seen] of this.peers) {
      if (now - seen > staleMilliseconds) this.peers.delete(peerId);
    }
    this.world.pruneRemotes(now, staleMilliseconds);
    this.syncBots();
    this.broadcastState(deltaTime);
  }

  broadcastLaunch(launch: ProjectileLaunch): void {
    this.network.sendLaunch(launch);
  }

  broadcastHit(hit: HitMessage): void {
    this.network.sendHit(hit);
  }

  broadcastBlast(blast: BlastMessage): void {
    this.network.sendBlast(blast);
  }

  broadcastTake(take: TakeMessage): void {
    this.network.sendTake(take);
  }

  dispose(): void {
    this.network.leave();
    this.world.clearRacers();
  }
}
