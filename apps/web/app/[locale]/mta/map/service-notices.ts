import type { ServiceAlert, ServiceStatus, StationOutage } from "./types";

import { getComplexRoutes, getComplexStationIds } from "./subway-map-data";

function includesAny(values: readonly string[], candidates: readonly string[]): boolean {
  return values.some(function isCandidate(value) {
    return candidates.includes(value);
  });
}

export function getRouteAlerts(
  status: ServiceStatus | null,
  routes: readonly string[],
): ServiceAlert[] {
  return (status?.alerts ?? []).filter(function affectsRoutes(alert) {
    return includesAny(alert.routes, routes);
  });
}

export function getStationAlerts(status: ServiceStatus | null, stationId: string): ServiceAlert[] {
  const stationIds = getComplexStationIds(stationId);
  const routes = getComplexRoutes(stationId);
  return (status?.alerts ?? []).filter(function affectsStation(alert) {
    return alert.stationIds.length > 0
      ? includesAny(alert.stationIds, stationIds)
      : includesAny(alert.routes, routes);
  });
}

export function getStationOutages(
  status: ServiceStatus | null,
  stationId: string,
): StationOutage[] {
  const stationIds = getComplexStationIds(stationId);
  return (status?.outages ?? []).filter(function isHere(outage) {
    return includesAny(outage.stationIds, stationIds);
  });
}

export function getDisruptedRoutes(status: ServiceStatus | null): ReadonlySet<string> {
  return new Set(
    (status?.alerts ?? []).flatMap(function readRoutes(alert) {
      return alert.isPlanned || alert.stationIds.length > 0 ? [] : alert.routes;
    }),
  );
}
