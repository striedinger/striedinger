import GtfsRealtimeBindings from "gtfs-realtime-bindings";
import { describe, expect, it } from "vitest";

import { parseServiceAlerts } from "./service-alerts";
import { parseStationOutages } from "./station-outages";

const { FeedMessage } = GtfsRealtimeBindings.transit_realtime;
const now = 1_798_340_000;

function createAlert(id: string, start: number, end: number, stopId?: string) {
  return {
    id,
    alert: {
      activePeriod: [{ start, end }],
      informedEntity: [{ routeId: "GS", ...(stopId === undefined ? {} : { stopId }) }],
      headerText: { translation: [{ text: `Notice ${id}`, language: "en" }] },
    },
  };
}

describe("service status", () => {
  it("keeps only alerts in effect now, with unplanned ones first", () => {
    const message = FeedMessage.fromObject({
      header: { gtfsRealtimeVersion: "2.0" },
      entity: [
        createAlert("lmm:planned_work:1", now - 60, now + 60, "901N"),
        createAlert("lmm:alert:2", now - 60, now + 60),
        createAlert("lmm:alert:over", now - 600, now - 60),
        createAlert("lmm:planned_work:later", now + 600, now + 900),
      ],
    });
    const alerts = parseServiceAlerts(message, now, () => "S");
    expect(alerts.map((alert) => alert.title)).toEqual([
      "Notice lmm:alert:2",
      "Notice lmm:planned_work:1",
    ]);
    expect(alerts[1]).toMatchObject({ isPlanned: true, routes: ["S"], stationIds: ["901"] });
  });

  it("lists current outages at their stations and hides past return times", () => {
    const outage = {
      equipment: "EL1",
      equipmenttype: "EL",
      serving: "Street to platform",
      outagedate: "12/26/2026 12:30:00 AM",
      estimatedreturntoservice: "12/27/2026 01:15:00 PM",
      isupcomingoutage: "N",
    };
    const outages = parseStationOutages(
      [
        outage,
        { ...outage, equipment: "EL2", estimatedreturntoservice: "12/26/2026 06:00:00 AM" },
        { ...outage, equipment: "EL3", isupcomingoutage: "Y" },
      ],
      [
        { equipmentno: "EL1", elevatorsgtfsstopid: "A31/L01" },
        { equipmentno: "EL2", elevatorsgtfsstopid: "635" },
        { equipmentno: "EL3", elevatorsgtfsstopid: "635" },
      ],
      "2026-12-26T22:00:00",
    );
    expect(outages).toMatchObject([
      { id: "EL1", stationIds: ["A31", "L01"], returnsAt: "2026-12-27T13:15:00" },
      { id: "EL2", returnsAt: null },
    ]);
  });
});
