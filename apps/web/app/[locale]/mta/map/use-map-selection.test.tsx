import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { useMapSelection } from "./use-map-selection";

describe("map selection links", () => {
  afterEach(() => {
    window.history.replaceState(null, "", "/");
  });

  it("opens a shared link and closes it without leaving the map", () => {
    window.history.replaceState(null, "", "/mta/map?train=gtfs%3A087650_4..S06R");
    const { result } = renderHook(() => useMapSelection());
    expect(result.current[0]).toEqual({ kind: "train", id: "gtfs:087650_4..S06R" });
    act(() => {
      result.current[1](null);
    });
    expect(result.current[0]).toBeNull();
    expect(window.location.search).toBe("");
  });

  it("keeps a bus's route in its link and drops it for the next place", () => {
    window.history.replaceState(null, "", "/mta/map?bus=NYCT_7120&route=B45");
    const { result } = renderHook(() => useMapSelection());
    expect(result.current[0]).toEqual({ kind: "bus", id: "NYCT_7120", route: "B45" });
    act(() => {
      result.current[1]({ kind: "station", id: "635" });
    });
    expect(window.location.search).toBe("?station=635");
  });

  it("closes the panel with the back button after moving between places", async () => {
    window.history.replaceState(null, "", "/mta/map");
    const { result } = renderHook(() => useMapSelection());
    act(() => {
      result.current[1]({ kind: "station", id: "635" });
    });
    act(() => {
      result.current[1]({ kind: "train", id: "gtfs:trip" });
    });
    expect(window.location.search).toBe("?train=gtfs%3Atrip");
    act(() => {
      window.history.back();
    });
    await waitFor(() => {
      expect(result.current[0]).toBeNull();
    });
    expect(window.location.pathname + window.location.search).toBe("/mta/map");
  });
});
