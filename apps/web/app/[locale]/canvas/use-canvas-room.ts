import type { Room } from "trystero";

import { useEffect, useRef, useState } from "react";

import type { CanvasClock } from "./canvas-clock";
import type { PainterIdentity } from "./painter-identity";
import type { StrokeBoard } from "./stroke-board";
import type { Peer } from "./types";

import { MessageRateLimiter } from "../../../lib/message-rate-limiter";
import { LiveSender } from "./live-sender";
import { type LiveUpdate, encodeLiveUpdate, parseLiveUpdate } from "./live-update";
import { parsePainterIdentity } from "./painter-identity";
import { type CanvasOperation, parseOperations } from "./shared-stroke";

const canvasAppId = "co.striedinger.canvas.v1";
const maximumMessagesPerSecond = 60;
const maximumRecentOperations = 20;
const maximumLivePoints = 4_000;
const maximumClockLead = 120_000;

interface RoomConnection {
  readonly liveSender: LiveSender;
  readonly sendOperation: (operation: CanvasOperation) => void;
}

type PeerMap = ReadonlyMap<string, Peer>;

function ignoreFailure() {}

function mergeLiveUpdate(peer: Peer, update: LiveUpdate): Peer {
  const { position, stroke } = update;
  if (!stroke || peer.stroke?.key !== stroke.key) return { ...peer, position, stroke };
  const points = [...peer.stroke.points, ...stroke.points].slice(-maximumLivePoints);
  return { ...peer, position, stroke: { ...stroke, points } };
}

function hasAbandonedErasing(peer: Peer, update: LiveUpdate) {
  return peer.stroke?.style.tool === "eraser" && peer.stroke.key !== update.stroke?.key;
}

function previewPeerErasing(board: StrokeBoard, peer: Peer, update: LiveUpdate) {
  const { stroke } = update;
  if (stroke?.style.tool !== "eraser") return;
  const lastPoint = peer.stroke?.key === stroke.key ? peer.stroke.points.at(-1) : undefined;
  board.previewErasing([...(lastPoint ? [lastPoint] : []), ...stroke.points], stroke.style.size);
}

export function useCanvasRoom(board: StrokeBoard, clock: CanvasClock, identity: PainterIdentity) {
  const [peers, setPeers] = useState<PeerMap>(new Map());
  const connectionRef = useRef<RoomConnection | null>(null);
  const recentOperations = useRef<CanvasOperation[]>([]);

  useEffect(
    function joinCanvasRoom() {
      let isCancelled = false;
      let activeRoom: Room | undefined;
      let activeSender: LiveSender | undefined;
      const currentPeers = new Map<string, Peer>();
      const limiters = new Map<string, MessageRateLimiter>();

      function publishPeers() {
        if (!isCancelled) setPeers(new Map(currentPeers));
      }

      function acceptsMessage(peerId: string) {
        const limiter =
          limiters.get(peerId) ?? new MessageRateLimiter(maximumMessagesPerSecond, 1_000);
        limiters.set(peerId, limiter);
        return limiter.allows(performance.now());
      }

      async function connect() {
        const { joinRoom, scale } = await import("trystero");
        if (isCancelled) return;
        const room = joinRoom(
          { appId: canvasAppId, identity: "none", use: [scale()] },
          window.location.host,
        );
        activeRoom = room;
        const identityAction = room.makeAction("identity");
        const liveAction = room.makeAction("live");
        const operationAction = room.makeAction("operation");

        const liveSender = new LiveSender(function sendLiveUpdate(update) {
          if (currentPeers.size === 0) return;
          liveAction.send(encodeLiveUpdate(update)).catch(ignoreFailure);
        });
        activeSender = liveSender;
        connectionRef.current = {
          liveSender,
          sendOperation(operation) {
            operationAction.send(JSON.stringify([operation])).catch(ignoreFailure);
          },
        };

        room.onPeerJoin(function greetPeer({ peerId }: { readonly peerId: string }) {
          identityAction.send({ ...identity.seed }, { target: peerId }).catch(ignoreFailure);
          if (recentOperations.current.length === 0) return;
          operationAction
            .send(JSON.stringify(recentOperations.current), { target: peerId })
            .catch(ignoreFailure);
        });
        room.onPeerLeave(function removePeer({ peerId }: { readonly peerId: string }) {
          const peer = currentPeers.get(peerId);
          currentPeers.delete(peerId);
          limiters.delete(peerId);
          if (peer?.stroke?.style.tool === "eraser") board.scheduleRepaint();
          publishPeers();
        });
        identityAction.onMessage(function receiveIdentity(
          data: unknown,
          { peerId }: { readonly peerId: string },
        ) {
          const peerIdentity = parsePainterIdentity(data);
          if (!peerIdentity || !acceptsMessage(peerId)) return;
          currentPeers.set(peerId, {
            id: peerId,
            identity: peerIdentity,
            position: null,
            stroke: null,
          });
          publishPeers();
        });
        liveAction.onMessage(function receiveLiveUpdate(
          data: unknown,
          { peerId }: { readonly peerId: string },
        ) {
          const peer = currentPeers.get(peerId);
          if (!peer || !acceptsMessage(peerId)) return;
          const update = parseLiveUpdate(data);
          if (!update) return;
          if (hasAbandonedErasing(peer, update)) board.scheduleRepaint();
          previewPeerErasing(board, peer, update);
          currentPeers.set(peerId, mergeLiveUpdate(peer, update));
          publishPeers();
        });
        operationAction.onMessage(function receiveOperations(
          data: unknown,
          { peerId }: { readonly peerId: string },
        ) {
          if (typeof data !== "string" || !acceptsMessage(peerId)) return;
          const latestOrder = clock.now() + maximumClockLead;
          board.apply(
            readOperations(data).filter(function hasPlausibleOrder(operation) {
              return operation.type === "remove" || operation.stroke.order <= latestOrder;
            }),
          );
          const peer = currentPeers.get(peerId);
          if (!peer?.stroke) return;
          currentPeers.set(peerId, { ...peer, stroke: null });
          publishPeers();
        });
      }

      connect().catch(ignoreFailure);

      return function leaveCanvasRoom() {
        isCancelled = true;
        connectionRef.current = null;
        activeSender?.stop();
        activeRoom?.leave().catch(ignoreFailure);
        setPeers(new Map());
      };
    },
    [board, clock, identity],
  );

  function shareOperation(operation: CanvasOperation) {
    recentOperations.current = [
      ...recentOperations.current.slice(1 - maximumRecentOperations),
      operation,
    ];
    connectionRef.current?.sendOperation(operation);
  }

  function getLiveSender() {
    return connectionRef.current?.liveSender;
  }

  return { getLiveSender, peers, shareOperation };
}

function readOperations(serialized: string): CanvasOperation[] {
  try {
    return parseOperations(JSON.parse(serialized));
  } catch {
    return [];
  }
}
