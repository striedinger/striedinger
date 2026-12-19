import { isRecord } from "../../../../lib/values";
import { isProjectileKind, type ProjectileLaunch } from "./items";

export const kartFlags = {
  drifting: 1,
  driftRight: 2,
  boosting: 4,
  star: 8,
  shrunk: 16,
  spinning: 32,
  racing: 256,
  finished: 512,
  grounded: 1024,
} as const;

const chargeShift = 6;
const maximumNameLength = 16;
const maximumKartsPerMessage = 8;
const coordinateLimit = 5000;

export interface KartSnapshot {
  readonly id: string;
  readonly racerIndex: number;
  readonly name: string;
  readonly x: number;
  readonly z: number;
  readonly y: number;
  readonly heading: number;
  readonly velocityX: number;
  readonly velocityZ: number;
  readonly flags: number;
  readonly chargeTier: number;
  readonly lap: number;
  readonly distance: number;
  readonly finishTime: number;
}

export type KartWire = readonly [
  string,
  number,
  string,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

export interface StateMessage {
  readonly time: number;
  readonly karts: readonly KartWire[];
}

export interface BlastMessage {
  readonly kind: "blackout" | "gator";
  readonly sourceId: string;
  readonly targetId: string | null;
}

export interface HitMessage {
  readonly projectileId: string;
}

function round(value: number, digits: number): number {
  const scale = 10 ** digits;
  return Math.round(value * scale) / scale;
}

export function encodeKart(snapshot: KartSnapshot): KartWire {
  return [
    snapshot.id,
    snapshot.racerIndex,
    snapshot.name,
    round(snapshot.x, 2),
    round(snapshot.z, 2),
    round(snapshot.y, 2),
    round(snapshot.heading, 3),
    round(snapshot.velocityX, 2),
    round(snapshot.velocityZ, 2),
    snapshot.flags | (snapshot.chargeTier << chargeShift),
    snapshot.lap,
    round(snapshot.distance, 1),
    round(snapshot.finishTime, 2),
  ];
}

function isFiniteWithin(value: unknown, limit: number): value is number {
  return typeof value === "number" && Number.isFinite(value) && Math.abs(value) <= limit;
}

export function sanitizeName(value: unknown): string {
  if (typeof value !== "string") return "";
  const cleaned = Array.from(value.replaceAll(/[\p{Cc}\p{Cf}]/gu, ""))
    .slice(0, maximumNameLength)
    .join("")
    .trim();
  return cleaned;
}

function isIdentifier(value: unknown): value is string {
  return typeof value === "string" && value.length > 0 && value.length <= 64;
}

function decodeKart(value: unknown): KartSnapshot | null {
  if (!Array.isArray(value) || value.length !== 13) return null;
  const [
    id,
    racerIndex,
    name,
    x,
    z,
    y,
    heading,
    velocityX,
    velocityZ,
    flags,
    lap,
    distance,
    finish,
  ] = value as readonly unknown[];
  if (!isIdentifier(id)) return null;
  if (!isFiniteWithin(racerIndex, 64) || !Number.isInteger(racerIndex)) return null;
  if (
    !isFiniteWithin(x, coordinateLimit) ||
    !isFiniteWithin(z, coordinateLimit) ||
    !isFiniteWithin(y, 100) ||
    !isFiniteWithin(heading, 10) ||
    !isFiniteWithin(velocityX, 400) ||
    !isFiniteWithin(velocityZ, 400) ||
    !isFiniteWithin(flags, 65_535) ||
    !isFiniteWithin(lap, 100) ||
    !isFiniteWithin(distance, coordinateLimit) ||
    !isFiniteWithin(finish, 10_000_000)
  ) {
    return null;
  }
  const integerFlags = Math.trunc(flags);
  return {
    id,
    racerIndex,
    name: sanitizeName(name),
    x,
    z,
    y,
    heading,
    velocityX,
    velocityZ,
    flags: integerFlags & ~(3 << chargeShift),
    chargeTier: (integerFlags >> chargeShift) & 3,
    lap: Math.trunc(lap),
    distance,
    finishTime: finish,
  };
}

export function decodeState(value: unknown): {
  readonly time: number;
  readonly karts: readonly KartSnapshot[];
} | null {
  if (!isRecord(value)) return null;
  const { time, karts } = value;
  if (!isFiniteWithin(time, 1e15) || !Array.isArray(karts)) return null;
  const decoded: KartSnapshot[] = [];
  for (const entry of karts.slice(0, maximumKartsPerMessage)) {
    const kart = decodeKart(entry);
    if (kart !== null) decoded.push(kart);
  }
  return { time, karts: decoded };
}

export function decodeLaunch(value: unknown, senderId: string): ProjectileLaunch | null {
  if (!isRecord(value)) return null;
  const { id, kind, ownerId, x, z, directionX, directionZ, speed, targetId } = value;
  if (!isIdentifier(id) || !isIdentifier(ownerId) || !isOwnedBy(ownerId, senderId)) return null;
  if (!isProjectileKind(kind)) return null;
  if (
    !isFiniteWithin(x, coordinateLimit) ||
    !isFiniteWithin(z, coordinateLimit) ||
    !isFiniteWithin(directionX, 1.01) ||
    !isFiniteWithin(directionZ, 1.01) ||
    !isFiniteWithin(speed, 200)
  ) {
    return null;
  }
  if (targetId !== null && !isIdentifier(targetId)) return null;
  return { id, kind, ownerId, x, z, directionX, directionZ, speed, targetId };
}

export function decodeHit(value: unknown): HitMessage | null {
  if (!isRecord(value) || !isIdentifier(value["projectileId"])) return null;
  return { projectileId: value["projectileId"] };
}

export function decodeBlast(value: unknown, senderId: string): BlastMessage | null {
  if (!isRecord(value)) return null;
  const { kind, sourceId, targetId } = value;
  if (kind !== "blackout" && kind !== "gator") return null;
  if (!isIdentifier(sourceId) || !isOwnedBy(sourceId, senderId)) return null;
  if (targetId !== null && !isIdentifier(targetId)) return null;
  return { kind, sourceId, targetId };
}

export function isOwnedBy(kartId: string, peerId: string): boolean {
  return kartId === peerId || kartId.startsWith(`${peerId}:`);
}

export function hasFlag(flags: number, flag: number): boolean {
  return (flags & flag) !== 0;
}
