"use client";
import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { HealthCalculatorMessageKey } from "./health-calculator-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { formatNumber } from "../shared/calculator-format";
import { CalculatorTable } from "../shared/calculator-table";
import { CsvDownloadButton } from "../shared/csv-download-button";
import { ResultHero } from "../shared/result-hero";
import { ResultRows } from "../shared/result-rows";
import {
  evenSplits,
  formatDuration,
  mileKilometers,
  parseDuration,
  predictRaceTime,
} from "./health";

interface PacePanelProps {
  readonly locale: string;
  readonly messages: ToolMessages<HealthCalculatorMessageKey>;
}

type PaceUnknown = "pace" | "time";
type DistanceUnit = "km" | "mi";

const races = [
  { id: "5k", kilometers: 5 },
  { id: "10k", kilometers: 10 },
  { id: "half", kilometers: 21.0975 },
  { id: "marathon", kilometers: 42.195 },
] as const;

export function PacePanel({ locale, messages }: PacePanelProps): React.JSX.Element {
  const [unknown, setUnknown] = useState<PaceUnknown>("pace");
  const [distanceUnit, setDistanceUnit] = useState<DistanceUnit>(locale === "en" ? "mi" : "km");
  const [distance, setDistance] = useState(locale === "en" ? 3.106_855_96 : 5);
  const [timeText, setTimeText] = useState("25:00");
  const [paceText, setPaceText] = useState("5:00");
  const kilometersPerUnit = distanceUnit === "km" ? 1 : mileKilometers;
  const distanceKm = distance * kilometersPerUnit;
  const totalSeconds =
    unknown === "pace" ? parseDuration(timeText) : parseDuration(paceText) * distance;
  const secondsPerKm = totalSeconds / distanceKm;
  const isValid = distanceKm > 0 && Number.isFinite(totalSeconds) && totalSeconds > 0;
  const paceInUnit = secondsPerKm * kilometersPerUnit;

  const raceLabels = {
    "5k": "5K",
    "10k": "10K",
    half: messages["Half marathon"],
    marathon: messages.Marathon,
  } as const;
  const splits = isValid ? evenSplits(distance, paceInUnit) : [];

  function speed(kilometers: number) {
    return formatNumber(locale, (kilometers / totalSeconds) * 3600, 2);
  }

  return (
    <>
      <IosSegmentedControl
        label={messages["Solve for"]}
        value={unknown}
        options={[
          { value: "pace", label: messages.Pace },
          { value: "time", label: messages.Time },
        ]}
        onChange={setUnknown}
      />
      <fieldset aria-label={messages.Race} className="grid grid-cols-4 gap-2">
        {races.map(function renderRace(race) {
          const raceDistance = race.kilometers / kilometersPerUnit;
          const isSelected = Math.abs(raceDistance - distance) < 1e-6;
          return (
            <button
              key={race.id}
              type="button"
              aria-pressed={isSelected}
              className={cn(
                iosChipButtonClassName,
                "justify-center truncate px-1",
                isSelected && "bg-ios-tint text-white",
              )}
              onClick={function selectRace() {
                setDistance(raceDistance);
              }}
            >
              {raceLabels[race.id]}
            </button>
          );
        })}
      </fieldset>
      <IosListSection
        className="px-0"
        footer={messages["Enter times as h:mm:ss and paces as mm:ss."]}
      >
        <ToolNumberRow
          label={messages.Distance}
          value={Math.round(distance * 1000) / 1000}
          min={0}
          unit={distanceUnit}
          onChange={setDistance}
        />
        <li className="px-4 py-2">
          <IosSegmentedControl
            label={messages["Distance unit"]}
            value={distanceUnit}
            options={[
              { value: "km", label: messages.Kilometers },
              { value: "mi", label: messages.Miles },
            ]}
            onChange={function changeUnit(nextUnit) {
              const nextKilometersPerUnit = nextUnit === "km" ? 1 : mileKilometers;
              setDistance((distance * kilometersPerUnit) / nextKilometersPerUnit);
              setDistanceUnit(nextUnit);
            }}
          />
        </li>
        {unknown === "pace" ? (
          <ToolTextInputRow
            label={messages.Time}
            value={timeText}
            placeholder="h:mm:ss"
            onChange={setTimeText}
          />
        ) : (
          <ToolTextInputRow
            label={formatMessage(messages["Pace per {unit}"], { unit: distanceUnit })}
            value={paceText}
            placeholder="mm:ss"
            onChange={setPaceText}
          />
        )}
      </IosListSection>
      {isValid ? (
        <>
          <ResultHero
            label={
              unknown === "pace"
                ? formatMessage(messages["Pace per {unit}"], { unit: distanceUnit })
                : messages["Finish time"]
            }
            value={
              unknown === "pace"
                ? `${formatDuration(paceInUnit)} /${distanceUnit}`
                : formatDuration(totalSeconds)
            }
          />
          <ResultRows
            copyLabel={messages.Copy}
            copiedLabel={messages.Copied}
            rows={[
              [messages["Finish time"], formatDuration(totalSeconds)],
              [messages["Pace per kilometer"], `${formatDuration(secondsPerKm)} /km`],
              [messages["Pace per mile"], `${formatDuration(secondsPerKm * mileKilometers)} /mi`],
              [
                messages.Speed,
                `${speed(distanceKm)} km/h · ${speed(distanceKm / mileKilometers)} mph`,
              ],
            ]}
          />
          <CalculatorTable
            heading={messages["Race predictions"]}
            columns={[messages.Race, messages["Predicted time"], messages.Pace]}
            rows={races.map(function predictRace(race) {
              const predicted = predictRaceTime(totalSeconds, distanceKm, race.kilometers);
              return [
                raceLabels[race.id],
                formatDuration(predicted),
                `${formatDuration((predicted / race.kilometers) * kilometersPerUnit)} /${distanceUnit}`,
              ];
            })}
            footer={
              messages[
                "Predictions use Riegel's formula, T₂ = T₁ × (D₂ ÷ D₁)^1.06, and assume equal training for the distance."
              ]
            }
          />
          <CalculatorTable
            heading={messages.Splits}
            action={
              <CsvDownloadButton
                label={messages["Export CSV"]}
                fileName="pace-splits.csv"
                rows={function buildCsvRows() {
                  return [
                    [`${messages.Distance} (${distanceUnit})`, messages.Time],
                    ...splits.map(function toCsvRow(split) {
                      return [Number(split.distance.toFixed(3)), formatDuration(split.time)];
                    }),
                  ];
                }}
              />
            }
            columns={[`${messages.Distance} (${distanceUnit})`, messages.Time]}
            rows={splits.map(function describeSplit(split) {
              return [formatNumber(locale, split.distance, 2), formatDuration(split.time)];
            })}
          />
        </>
      ) : null}
    </>
  );
}
