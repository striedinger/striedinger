import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import type { LiveTrain, LiveTrainSnapshot } from "./types";

import { useStopAlert } from "./use-stop-alert";

const now = 1_800_000_000;

function createTrain(arrivalSeconds: number): LiveTrain {
  return {
    id: "gtfs:train",
    route: "4",
    direction: "S",
    destination: "640",
    origin: null,
    approachStationId: null,
    stops: [
      ["631", arrivalSeconds - 300],
      ["635", arrivalSeconds],
    ],
  };
}

function createSnapshot(trains: readonly LiveTrain[]): LiveTrainSnapshot {
  return { trains, waitingTrains: [], updatedAt: now, isComplete: true };
}

describe("get-off alert", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(now * 1_000);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("follows a delayed train and rings shortly before the stop", () => {
    const { result, rerender } = renderHook(
      (snapshot: LiveTrainSnapshot) => useStopAlert(snapshot),
      {
        initialProps: createSnapshot([createTrain(now + 600)]),
      },
    );
    act(() => {
      result.current.toggle(createTrain(now + 600), "635");
    });
    rerender(createSnapshot([createTrain(now + 900)]));
    act(() => {
      vi.advanceTimersByTime(700_000);
    });
    expect(result.current.alert?.isRinging).toBe(false);
    act(() => {
      vi.advanceTimersByTime(130_000);
    });
    expect(result.current.alert?.isRinging).toBe(true);
  });

  it("still rings when the train drops out of the live data", () => {
    const { result, rerender } = renderHook(
      (snapshot: LiveTrainSnapshot) => useStopAlert(snapshot),
      {
        initialProps: createSnapshot([createTrain(now + 600)]),
      },
    );
    act(() => {
      result.current.toggle(createTrain(now + 600), "635");
    });
    rerender(createSnapshot([]));
    act(() => {
      vi.advanceTimersByTime(530_000);
    });
    expect(result.current.alert?.isRinging).toBe(true);
    act(() => {
      result.current.cancel();
    });
    expect(result.current.alert).toBeNull();
  });
});
