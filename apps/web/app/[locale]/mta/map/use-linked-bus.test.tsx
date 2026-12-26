import { renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import type { LiveBus } from "./types";

import { useLinkedBus } from "./use-linked-bus";

const bus: LiveBus = {
  id: "NYCT_7120",
  route: "B45",
  color: "#ee352e",
  headsign: "Downtown Bklyn",
  nextStop: "",
  updatedAt: 1_000,
  path: "fcebMokfwFvFM",
};

function openLink(shownBuses: readonly LiveBus[], response: Response) {
  const load = vi.fn<() => Promise<Response>>().mockResolvedValue(response);
  const showBus = vi.fn<(found: LiveBus) => void>();
  vi.stubGlobal("fetch", load);
  const { result } = renderHook(() => useLinkedBus(bus.id, shownBuses, true, showBus));
  return { load, showBus, result };
}

describe("bus links", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("finds a bus that is not on the map yet", async () => {
    const { result, showBus } = openLink([], Response.json([bus]));
    expect(result.current.status).toBe("searching");
    await waitFor(() => {
      expect(showBus).toHaveBeenCalledWith(bus);
    });
    expect(result.current).toMatchObject({ status: "found", bus });
  });

  it("reports buses that are gone and failed searches differently", async () => {
    const gone = openLink([], Response.json([]));
    await waitFor(() => {
      expect(gone.result.current.status).toBe("missing");
    });
    const failed = openLink([], new Response(null, { status: 503 }));
    await waitFor(() => {
      expect(failed.result.current.status).toBe("error");
    });
  });

  it("does not search for a bus tapped on the map", async () => {
    const { load, result } = openLink([bus], Response.json([bus]));
    await waitFor(() => {
      expect(result.current.status).toBe("missing");
    });
    expect(load).not.toHaveBeenCalled();
  });
});
