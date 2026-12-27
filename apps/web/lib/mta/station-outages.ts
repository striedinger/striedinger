import type { StationOutage } from "../../app/[locale]/mta/map/types";

import { hasText, isRecord } from "../values";

function readField(record: Readonly<Record<string, unknown>>, name: string): string {
  const value = record[name];
  return typeof value === "string" ? value.trim() : "";
}

function toLocalTime(value: string): string | null {
  const match =
    /^(\d{2})\/(\d{2})\/(\d{4}) (\d{2}):(\d{2}):\d{2} (AM|PM)$/u.exec(value) ?? undefined;
  if (!match) return null;
  const [, month = "", day = "", year = "", hour = "", minute = "", half = ""] = match;
  const hours = (Number(hour) % 12) + (half === "PM" ? 12 : 0);
  return `${year}-${month}-${day}T${String(hours).padStart(2, "0")}:${minute}:00`;
}

export function parseStationOutages(
  outages: unknown,
  equipment: unknown,
  localNow: string,
): StationOutage[] {
  if (!Array.isArray(outages) || !Array.isArray(equipment))
    throw new TypeError("MTA outages have an unexpected format");
  const stationsByEquipment = new Map<string, readonly string[]>();
  for (const item of equipment)
    if (isRecord(item))
      stationsByEquipment.set(
        readField(item, "equipmentno"),
        readField(item, "elevatorsgtfsstopid").split("/").filter(Boolean),
      );
  return outages.flatMap(function toOutage(item: unknown): StationOutage[] {
    if (!isRecord(item) || readField(item, "isupcomingoutage") === "Y") return [];
    const startsAt = toLocalTime(readField(item, "outagedate"));
    if (startsAt !== null && startsAt > localNow) return [];
    const id = readField(item, "equipment");
    const stationIds = stationsByEquipment.get(id) ?? [];
    if (!hasText(id) || stationIds.length === 0) return [];
    const returnsAt = toLocalTime(readField(item, "estimatedreturntoservice"));
    return [
      {
        id,
        kind: readField(item, "equipmenttype") === "ES" ? "escalator" : "elevator",
        stationIds,
        place: readField(item, "serving"),
        returnsAt: returnsAt !== null && returnsAt > localNow ? returnsAt : null,
      },
    ];
  });
}
