import {
  createLocalPath,
  sampleLocalPath,
  type LocalPath,
} from "../../app/[locale]/mta/map/local-path";
import { toCoordinate } from "../../app/[locale]/mta/map/local-space";

export interface FerrySailing {
  readonly id: string;
  readonly service: string;
  readonly from: string;
  readonly to: string;
  readonly departure: number;
  readonly arrival: number;
  readonly path: string;
}

export interface FerryService {
  readonly id: string;
  readonly weekdays: readonly boolean[];
  readonly start: string;
  readonly end: string;
  readonly addedDates: readonly string[];
  readonly removedDates: readonly string[];
}

interface FerryPlace {
  readonly longitude: number;
  readonly latitude: number;
  readonly heading: number;
  readonly speed: number;
}

export interface ScheduledFerry extends FerryPlace {
  readonly sailing: FerrySailing;
  readonly arrivesIn: number;
}

const daySeconds = 86_400;
const boardingSeconds = 240;
const dockedSeconds = 60;
const accelerationShare = 0.12;
const headingReachMeters = 20;
const keepRightMeters = 40;

function getNewYorkClock(nowSeconds: number) {
  const parts = new Map(
    new Intl.DateTimeFormat("en-US", {
      timeZone: "America/New_York",
      hourCycle: "h23",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    })
      .formatToParts(new Date(nowSeconds * 1_000))
      .map(function toEntry<PartType extends Intl.DateTimeFormatPart>(part: Readonly<PartType>) {
        return [part.type, Number(part.value)] as const;
      }),
  );
  function read(part: Intl.DateTimeFormatPartTypes): number {
    return parts.get(part) ?? 0;
  }
  return {
    midnight: Date.UTC(read("year"), read("month") - 1, read("day")) / 1_000,
    seconds: read("hour") * 3_600 + read("minute") * 60 + read("second"),
  };
}

function runsOnDay(service: FerryService, midnight: number): boolean {
  const day = new Date(midnight * 1_000);
  const date = day.toISOString().slice(0, 10).replaceAll("-", "");
  if (service.addedDates.includes(date)) return true;
  if (service.removedDates.includes(date)) return false;
  return service.start <= date && date <= service.end && service.weekdays[day.getUTCDay()] === true;
}

export function getPathHeading(path: LocalPath, distance: number): number {
  const start = sampleLocalPath(path, Math.min(distance, path.length - headingReachMeters));
  const end = sampleLocalPath(path, Math.max(distance, 0) + headingReachMeters);
  const degrees = (Math.atan2(end[0] - start[0], start[1] - end[1]) * 180) / Math.PI;
  return (degrees + 360) % 360;
}

function placeAlongPath(polyline: string, progress: number, duration: number): FerryPlace {
  const path = createLocalPath(polyline);
  const cruise = 1 / (1 - accelerationShare);
  const edge = Math.min(progress, 1 - progress);
  const covered =
    edge < accelerationShare
      ? (cruise * edge ** 2) / (2 * accelerationShare)
      : cruise * (edge - accelerationShare / 2);
  const distance = path.length * (progress <= 0.5 ? covered : 1 - covered);
  const heading = getPathHeading(path, distance);
  const radians = (heading * Math.PI) / 180;
  const middle = sampleLocalPath(path, distance);
  const [longitude, latitude] = toCoordinate([
    middle[0] + Math.cos(radians) * keepRightMeters,
    middle[1] + Math.sin(radians) * keepRightMeters,
  ]);
  return {
    longitude,
    latitude,
    heading,
    speed: (path.length / duration) * cruise * Math.min(1, edge / accelerationShare),
  };
}

export function getScheduledFerries(
  sailings: readonly FerrySailing[],
  services: readonly FerryService[],
  nowSeconds: number,
): ScheduledFerry[] {
  const { midnight, seconds } = getNewYorkClock(nowSeconds);
  return [-1, 0, 1].flatMap(function readDay(daysAgo) {
    const clock = seconds + daysAgo * daySeconds;
    const runningServices = new Set(
      services.flatMap(function getRunningId(service) {
        return runsOnDay(service, midnight - daysAgo * daySeconds) ? [service.id] : [];
      }),
    );
    return sailings.flatMap(function locateSailing(sailing) {
      if (
        !runningServices.has(sailing.service) ||
        clock < sailing.departure - boardingSeconds ||
        clock > sailing.arrival + dockedSeconds
      )
        return [];
      const duration = sailing.arrival - sailing.departure;
      const progress = Math.min(1, Math.max(0, (clock - sailing.departure) / duration));
      return [
        {
          ...placeAlongPath(sailing.path, progress, duration),
          sailing,
          arrivesIn: sailing.arrival - clock,
        },
      ];
    });
  });
}
