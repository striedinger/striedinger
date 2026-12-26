import type * as React from "react";

import { CloudBoltIcon } from "@workspace/icons/cloud-bolt-icon";
import { CloudFogIcon } from "@workspace/icons/cloud-fog-icon";
import { CloudIcon } from "@workspace/icons/cloud-icon";
import { CloudRainIcon } from "@workspace/icons/cloud-rain-icon";
import { CloudSnowIcon } from "@workspace/icons/cloud-snow-icon";
import { MoonIcon } from "@workspace/icons/moon-icon";
import { SunIcon } from "@workspace/icons/sun-icon";
import { cn } from "@workspace/ui/lib/utils";

import type { CityWeather, SubwayMapLabels } from "./types";

import { getNumberFormat } from "../../../../lib/intl-cache";

interface WeatherPillProps {
  readonly labels: SubwayMapLabels;
  readonly locale: string;
  readonly weather: CityWeather | null;
  readonly isDaytime: boolean;
  readonly isShown: boolean;
  readonly onToggle: () => void;
}

const icons = {
  cloudy: CloudIcon,
  fog: CloudFogIcon,
  lightRain: CloudRainIcon,
  rain: CloudRainIcon,
  heavyRain: CloudRainIcon,
  snow: CloudSnowIcon,
  thunderstorm: CloudBoltIcon,
} as const;

function formatTemperature(celsius: number, locale: string): string {
  const isFahrenheit = locale === "en";
  return getNumberFormat(locale, {
    style: "unit",
    unit: isFahrenheit ? "fahrenheit" : "celsius",
    unitDisplay: "narrow",
    maximumFractionDigits: 0,
  }).format(isFahrenheit ? celsius * 1.8 + 32 : celsius);
}

export function WeatherPill<Props extends WeatherPillProps>({
  labels,
  locale,
  weather,
  isDaytime,
  isShown,
  onToggle,
}: Readonly<Props>): React.JSX.Element {
  const kind = weather?.kind;
  const skyIcon = isDaytime ? SunIcon : MoonIcon;
  const Icon =
    kind === undefined || kind === "clear" || kind === "partlyCloudy" ? skyIcon : icons[kind];

  return (
    <button
      type="button"
      aria-pressed={isShown}
      title={isShown ? labels.hideSky : labels.showSky}
      className={cn(
        "pointer-events-auto relative flex h-8 items-center gap-1.5 self-start rounded-full bg-ios-grouped-cell pr-3.5 pl-2.5 text-ios-footnote font-medium text-ios-label shadow-ios-raised outline-none before:absolute before:inset-x-0 before:-inset-y-1.5 focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:scale-94 motion-safe:transition-transform [&_svg]:size-4.5",
        !isShown && "text-ios-secondary-label",
      )}
      onClick={onToggle}
    >
      <Icon />
      {weather ? (
        <span className="font-semibold tabular-nums">
          {formatTemperature(weather.celsius, locale)}
        </span>
      ) : null}
      <span>{kind ? labels.weather[kind] : isDaytime ? labels.daytime : labels.nighttime}</span>
    </button>
  );
}
