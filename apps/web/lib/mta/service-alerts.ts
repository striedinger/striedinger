import type GtfsRealtimeBindings from "gtfs-realtime-bindings";

import type { ServiceAlert } from "../../app/[locale]/mta/map/types";

import { hasText } from "../values";

type FeedMessage = GtfsRealtimeBindings.transit_realtime.FeedMessage;
type FeedEntity = GtfsRealtimeBindings.transit_realtime.IFeedEntity;
type TimeRange = GtfsRealtimeBindings.transit_realtime.ITimeRange;
type Translation = GtfsRealtimeBindings.transit_realtime.TranslatedString.ITranslation;

const longestDetails = 900;

function readEnglish<TranslationType extends Translation>(
  translations: ReadonlyArray<Readonly<TranslationType>>,
): string {
  const english = translations.find(function isPlainEnglish<CandidateType extends Translation>(
    candidate: Readonly<CandidateType>,
  ) {
    return candidate.language === "en";
  });
  return (english?.text ?? "")
    .replaceAll(/[^\S\n]+/gu, " ")
    .replaceAll(/\n{3,}/gu, "\n\n")
    .trim();
}

function shorten(text: string): string {
  if (text.length <= longestDetails) return text;
  const shortened = text.slice(0, longestDetails);
  return `${shortened.slice(0, Math.max(shortened.lastIndexOf(" "), 1))}…`;
}

function isActive<PeriodType extends TimeRange>(
  periods: ReadonlyArray<Readonly<PeriodType>>,
  nowSeconds: number,
): boolean {
  if (periods.length === 0) return true;
  return periods.some(function containsNow<CandidateType extends TimeRange>({
    start,
    end,
  }: Readonly<CandidateType>) {
    const endSeconds = Number(end ?? 0);
    return Number(start ?? 0) <= nowSeconds && (endSeconds === 0 || endSeconds >= nowSeconds);
  });
}

export function parseServiceAlerts<MessageType extends FeedMessage>(
  message: Readonly<MessageType>,
  nowSeconds: number,
  readRoute: (route: string) => string,
): ServiceAlert[] {
  const alerts = message.entity.flatMap(function toAlert<EntityType extends FeedEntity>({
    id,
    alert,
  }: Readonly<EntityType>): ServiceAlert[] {
    if (!alert || !isActive(alert.activePeriod ?? [], nowSeconds)) return [];
    const title = readEnglish(alert.headerText?.translation ?? []);
    if (!hasText(title)) return [];
    const routes = new Set<string>();
    const stationIds = new Set<string>();
    for (const { routeId, stopId } of alert.informedEntity ?? []) {
      if (hasText(routeId)) routes.add(readRoute(routeId));
      if (hasText(stopId)) stationIds.add(stopId.replace(/[NS]$/u, ""));
    }
    if (routes.size === 0 && stationIds.size === 0) return [];
    return [
      {
        id,
        routes: [...routes],
        stationIds: [...stationIds],
        isPlanned: id.includes("planned"),
        title,
        details: shorten(readEnglish(alert.descriptionText?.translation ?? [])),
      },
    ];
  });
  return alerts.toSorted(function unplannedFirst(first, second) {
    return Number(first.isPlanned) - Number(second.isPlanned);
  });
}
