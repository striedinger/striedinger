import { describe, expect, it } from "vitest";

import { findNearbyStations, findStations } from "./station-search";
import { searchablePlaces } from "./subway-map-data";

describe("station search", () => {
  it.each([
    ["times square", "Times Sq-42 St"],
    ["Union Square", "14 St-Union Sq"],
    ["42nd street", "Times Sq-42 St"],
    ["port authority", "Times Sq-42 St"],
    ["14th st", "14 St"],
    ["barclays center", "Atlantic Av-Barclays Ctr"],
    ["bedford ave", "Bedford Av"],
    ["penn station", "34 St-Penn Station"],
  ])("finds %s", (query, name) => {
    const names = findStations(searchablePlaces, query).map((station) => station.name);
    expect(names).toContain(name);
  });

  it("lists the closest stations first", () => {
    const [closest] = findNearbyStations(searchablePlaces, [-73.9903, 40.7347]);
    expect(closest?.name).toBe("14 St-Union Sq");
  });

  it("finds nothing for unknown places", () => {
    expect(findStations(searchablePlaces, "hogwarts")).toEqual([]);
    expect(findStations(searchablePlaces, " - ")).toEqual([]);
  });
});
