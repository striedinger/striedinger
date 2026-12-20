import type { MessageAction, Room } from "trystero";

import type { ProjectileLaunch } from "./items";

import {
  decodeBlast,
  decodeHit,
  decodeLaunch,
  decodeState,
  decodeTake,
  type BlastMessage,
  type HitMessage,
  type KartSnapshot,
  type StateMessage,
  type TakeMessage,
} from "./net-messages";

const appId = "co.striedinger.gridlock.v3";
const worldRoom = "midtown-open-world-1";

export type NetworkStatus = "connecting" | "online" | "offline";

export interface NetworkHandlers {
  readonly onState: (peerId: string, time: number, karts: readonly KartSnapshot[]) => void;
  readonly onLaunch: (launch: ProjectileLaunch) => void;
  readonly onHit: (hit: HitMessage) => void;
  readonly onTake: (take: TakeMessage) => void;
  readonly onBlast: (blast: BlastMessage) => void;
  readonly onPeerLeave: (peerId: string) => void;
  readonly onStatus: (status: NetworkStatus) => void;
}

interface PeerContext {
  readonly peerId: string;
}

interface Actions {
  readonly state: MessageAction<StateMessage>;
  readonly launch: MessageAction<ProjectileLaunch>;
  readonly hit: MessageAction<HitMessage>;
  readonly blast: MessageAction<BlastMessage>;
  readonly take: MessageAction<TakeMessage>;
}

export class WorldNetwork {
  private room: Room | null = null;
  private actions: Actions | null = null;
  private closed = false;
  selfId = "";

  async connect(handlers: NetworkHandlers): Promise<void> {
    handlers.onStatus("connecting");
    if (!("RTCPeerConnection" in window)) {
      handlers.onStatus("offline");
      return;
    }
    try {
      const { joinRoom, scale } = await import("trystero");
      if (this.closed) return;
      const room = joinRoom(
        { appId, identity: "none", use: [scale({ maxDirectPeers: 10 })] },
        worldRoom,
      );
      this.room = room;
      const self = await room.getSelf();
      if (this.isClosed()) {
        await room.leave();
        return;
      }
      this.selfId = self.peerId;
      const actions: Actions = {
        state: room.makeAction<StateMessage>("state"),
        launch: room.makeAction<ProjectileLaunch>("launch"),
        hit: room.makeAction<HitMessage>("hit"),
        blast: room.makeAction<BlastMessage>("blast"),
        take: room.makeAction<TakeMessage>("take"),
      };
      this.actions = actions;
      actions.state.onMessage(function receiveState(data: unknown, context: PeerContext) {
        const state = decodeState(data);
        if (state !== null) handlers.onState(context.peerId, state.time, state.karts);
      });
      actions.launch.onMessage(function receiveLaunch(data: unknown, context: PeerContext) {
        const launch = decodeLaunch(data, context.peerId);
        if (launch !== null) handlers.onLaunch(launch);
      });
      actions.hit.onMessage(function receiveHit(data: unknown) {
        const hit = decodeHit(data);
        if (hit !== null) handlers.onHit(hit);
      });
      actions.take.onMessage(function receiveTake(data: unknown) {
        const take = decodeTake(data);
        if (take !== null) handlers.onTake(take);
      });
      actions.blast.onMessage(function receiveBlast(data: unknown, context: PeerContext) {
        const blast = decodeBlast(data, context.peerId);
        if (blast !== null) handlers.onBlast(blast);
      });
      room.onPeerLeave(function removePeer(context: PeerContext) {
        handlers.onPeerLeave(context.peerId);
      });
      room.onError(function reportError() {
        handlers.onStatus("offline");
      });
      handlers.onStatus("online");
    } catch {
      handlers.onStatus("offline");
    }
  }

  private isClosed(): boolean {
    return this.closed;
  }

  sendState(message: StateMessage): void {
    void this.actions?.state.send(message).catch(ignoreSendFailure);
  }

  sendLaunch(launch: ProjectileLaunch): void {
    void this.actions?.launch.send(launch).catch(ignoreSendFailure);
  }

  sendHit(hit: HitMessage): void {
    void this.actions?.hit.send(hit).catch(ignoreSendFailure);
  }

  sendTake(take: TakeMessage): void {
    void this.actions?.take.send(take).catch(ignoreSendFailure);
  }

  sendBlast(blast: BlastMessage): void {
    void this.actions?.blast.send(blast).catch(ignoreSendFailure);
  }

  leave(): void {
    this.closed = true;
    this.actions = null;
    const room = this.room;
    this.room = null;
    void room?.leave().catch(ignoreSendFailure);
  }
}

function ignoreSendFailure(): void {}
