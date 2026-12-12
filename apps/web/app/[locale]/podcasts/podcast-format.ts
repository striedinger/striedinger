import { getDateTimeFormat, getNumberFormat, getRelativeTimeFormat } from "../../../lib/intl-cache";

const dayMilliseconds = 86_400_000;

function startOfDay(timestamp: number) {
  const date = new Date(timestamp);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

export function formatListeningDuration(totalSeconds: number, locale: string) {
  const totalMinutes = Math.max(1, Math.round(totalSeconds / 60));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  const hourFormatter = getNumberFormat(locale, {
    style: "unit",
    unit: "hour",
    unitDisplay: "short",
  });
  const minuteFormatter = getNumberFormat(locale, {
    style: "unit",
    unit: "minute",
    unitDisplay: "short",
  });
  if (hours === 0) return minuteFormatter.format(minutes);
  if (minutes === 0) return hourFormatter.format(hours);
  return `${hourFormatter.format(hours)} ${minuteFormatter.format(minutes)}`;
}

export function formatPlaybackTime(seconds: number) {
  const roundedSeconds = Number.isFinite(seconds) && seconds > 0 ? Math.floor(seconds) : 0;
  const hours = Math.floor(roundedSeconds / 3_600);
  const minutes = Math.floor((roundedSeconds % 3_600) / 60);
  const remainingSeconds = String(roundedSeconds % 60).padStart(2, "0");
  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${remainingSeconds}`
    : `${minutes}:${remainingSeconds}`;
}

export function formatEpisodeDate(publishedAt: string, locale: string, now: number) {
  const timestamp = Date.parse(publishedAt);
  if (!Number.isFinite(timestamp)) return "";
  const dayDifference = Math.round((startOfDay(now) - startOfDay(timestamp)) / dayMilliseconds);
  if (dayDifference <= 1 && dayDifference >= 0) {
    return getRelativeTimeFormat(locale, { numeric: "auto" }).format(-dayDifference, "day");
  }
  if (dayDifference > 1 && dayDifference < 7) {
    return getDateTimeFormat(locale, { weekday: "long" }).format(timestamp);
  }
  const isSameYear = new Date(timestamp).getFullYear() === new Date(now).getFullYear();
  return getDateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    ...(isSameYear ? {} : { year: "numeric" }),
  }).format(timestamp);
}

export function formatPlaybackRate(rate: number, locale: string) {
  return `${getNumberFormat(locale, { maximumFractionDigits: 2 }).format(rate)}×`;
}
