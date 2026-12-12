import { readFileSync, writeFileSync } from "node:fs";

const sourceDirectory = process.argv[2];
const outputPath = process.argv[3];
if (
  sourceDirectory === undefined ||
  sourceDirectory === "" ||
  outputPath === undefined ||
  outputPath === ""
)
  throw new Error("Usage: node generate-mta-stations.mts <gtfs-directory> <output-path>");

const stationById = new Map<
  string,
  {
    readonly id: string;
    readonly name: string;
    readonly latitude: number;
    readonly longitude: number;
    readonly routes: Set<string>;
  }
>();
for (const line of readFileSync(`${sourceDirectory}/stops.txt`, "utf8")
  .trim()
  .split("\n")
  .slice(1)) {
  const [id, name, latitude, longitude, locationType] = line.trim().split(",");
  if (locationType === "1" && id !== undefined && name !== undefined)
    stationById.set(id, {
      id,
      name,
      latitude: Number(latitude),
      longitude: Number(longitude),
      routes: new Set(),
    });
}

const routeByTrip = new Map<string, string>();
for (const line of readFileSync(`${sourceDirectory}/trips.txt`, "utf8")
  .trim()
  .split("\n")
  .slice(1)) {
  const [routeId, tripId] = line.trim().split(",");
  if (routeId !== undefined && tripId !== undefined) routeByTrip.set(tripId, routeId);
}

for (const line of readFileSync(`${sourceDirectory}/stop_times.txt`, "utf8")
  .trim()
  .split("\n")
  .slice(1)) {
  const [tripId, directionalStopId] = line.trim().split(",");
  if (
    tripId === undefined ||
    tripId === "" ||
    directionalStopId === undefined ||
    directionalStopId === ""
  )
    continue;
  const stationId = directionalStopId.replace(/[NS]$/u, "");
  const station = stationById.get(stationId);
  const route = routeByTrip.get(tripId);
  if (station && route !== undefined && route !== "") station.routes.add(route.replace(/X$/u, ""));
}

const stations = [...stationById.values()].map(function serializeStation(station) {
  return {
    id: station.id,
    name: station.name,
    latitude: station.latitude,
    longitude: station.longitude,
    routes: [...station.routes].toSorted((first, second) => first.localeCompare(second)),
  };
});
writeFileSync(outputPath, `${JSON.stringify(stations)}\n`);
