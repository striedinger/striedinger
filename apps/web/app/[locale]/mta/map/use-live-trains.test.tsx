import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { encodeSnapshot } from "../../../../lib/mta/snapshot-text";
import { useLiveTrains } from "./use-live-trains";

const snapshot = { trains: [], waitingTrains: [], updatedAt: 1_000, isComplete: true };

async function advance(milliseconds: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(milliseconds);
  });
}

describe("live train updates", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("keeps the last trains while offline and recovers when the connection returns", async () => {
    const load = vi.fn<() => Promise<Response>>();
    load.mockResolvedValueOnce(new Response(encodeSnapshot(snapshot)));
    load.mockRejectedValue(new TypeError("Failed to fetch"));
    vi.stubGlobal("fetch", load);
    const { result, unmount } = renderHook(() => useLiveTrains());

    await advance(20_000);
    expect(result.current).toMatchObject({ latestSnapshot: snapshot, isStale: false });

    await advance(70_000);
    expect(result.current).toMatchObject({ latestSnapshot: snapshot, isStale: true });

    load.mockResolvedValue(new Response(encodeSnapshot({ ...snapshot, updatedAt: 2_000 })));
    window.dispatchEvent(new Event("online"));
    await advance(0);
    expect(result.current.latestSnapshot?.updatedAt).toBe(2_000);
    expect(result.current.isStale).toBe(false);
    unmount();
  });
});
