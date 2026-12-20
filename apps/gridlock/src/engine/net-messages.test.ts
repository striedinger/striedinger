import { describe, expect, it } from "vitest";

import {
  decodeBlast,
  decodeHit,
  decodeLaunch,
  decodeState,
  decodeTake,
  encodeKart,
  kartFlags,
  type KartSnapshot,
} from "./net-messages";

const snapshot: KartSnapshot = {
  id: "peer-a:bot-1",
  racerIndex: 3,
  name: "Cabbie Carla",
  x: 12.345,
  z: -210.5,
  y: 0.4,
  heading: 1.23456,
  velocityX: 1.5,
  velocityZ: -48.25,
  flags: kartFlags.grounded | kartFlags.drifting,
  chargeTier: 2,
  score: 4,
};

describe("world network messages", function () {
  it("round-trips kart state through the wire format", function () {
    const decoded = decodeState({ time: 1, karts: [encodeKart(snapshot)] });

    expect(decoded?.karts).toEqual([{ ...snapshot, x: 12.35, heading: 1.235 }]);
  });

  it("drops malformed karts and strips control characters from names", function () {
    const wire = [...encodeKart({ ...snapshot, name: "Sl\u0007ice\u202E" })];
    const corrupt = [...encodeKart(snapshot)];
    corrupt[3] = Number.POSITIVE_INFINITY;
    const decoded = decodeState({ time: 1, karts: [wire, corrupt, "kart"] });

    expect(decoded?.karts.map((kart) => kart.name)).toEqual(["Slice"]);
  });

  it("rejects launches and blasts claimed for another player's kart", function () {
    const launch = {
      id: "peer-b:7",
      kind: "pigeon",
      ownerId: "peer-b",
      x: 0,
      z: 0,
      directionX: 0,
      directionZ: -1,
      speed: 90,
      targetId: "peer-a",
    };

    expect(decodeLaunch(launch, "peer-a")).toBeNull();
    expect(decodeLaunch(launch, "peer-b")).toEqual(launch);
    expect(
      decodeBlast({ kind: "gator", sourceId: "peer-b:bot-2", targetId: null }, "peer-a"),
    ).toBeNull();
    expect(decodeLaunch({ ...launch, kind: "anvil" }, "peer-b")).toBeNull();
  });

  it("accepts item box pickups and hits only in their expected shape", function () {
    expect(decodeTake({ slot: 3, generation: 39_000_000 })).toEqual({
      slot: 3,
      generation: 39_000_000,
    });
    expect(decodeTake({ slot: 1.5, generation: 2 })).toBeNull();
    expect(decodeHit({ projectileId: null, attackerId: "peer-a:bot-1" })).toEqual({
      projectileId: null,
      attackerId: "peer-a:bot-1",
    });
    expect(decodeHit({ projectileId: "peer-b:4", attackerId: "" })).toBeNull();
  });
});
