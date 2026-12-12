"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { TimersMessageKey } from "./timers-messages";

import { iosFilledButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { getNumberFormat } from "../../../../../../lib/intl-cache";
import { StopwatchDisplay } from "./stopwatch-display";
import { findLapExtremes, formatStopwatch } from "./timer-math";

interface StopwatchPanelProps {
  readonly isActive: boolean;
  readonly locale: string;
  readonly messages: ToolMessages<TimersMessageKey>;
}

const secondaryButtonClassName =
  "flex h-12.5 items-center justify-center rounded-full bg-ios-fill px-6 text-ios-body font-semibold text-ios-label outline-none select-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:scale-[0.97] disabled:opacity-50 motion-reduce:transition-none";

const maximumLaps = 500;

function describeLaps(laps: readonly number[]) {
  let split = 0;
  return laps.map(function describeLap(lap, index) {
    split += lap;
    const previous = laps[index - 1];
    return {
      number: index + 1,
      lap,
      split,
      delta: previous === undefined ? undefined : lap - previous,
    };
  });
}

export function StopwatchPanel({
  isActive,
  locale,
  messages,
}: StopwatchPanelProps): React.JSX.Element {
  const [startedAt, setStartedAt] = useState<number | null>(null);
  const [accumulated, setAccumulated] = useState(0);
  const [laps, setLaps] = useState<readonly number[]>([]);
  const isRunning = startedAt !== null;
  const extremes = findLapExtremes(laps);
  const deltaFormat = getNumberFormat(locale, {
    style: "unit",
    unit: "second",
    unitDisplay: "narrow",
    signDisplay: "exceptZero",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  const lapRows = describeLaps(laps);

  function elapsedNow() {
    return accumulated + (startedAt === null ? 0 : performance.now() - startedAt);
  }

  return (
    <>
      <div className="flex justify-center rounded-ios-xl bg-ios-grouped-cell px-6 py-10">
        <StopwatchDisplay accumulated={accumulated} startedAt={startedAt} isVisible={isActive} />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <button
          type="button"
          className={secondaryButtonClassName}
          disabled={!isRunning && accumulated === 0}
          onClick={function lapOrReset() {
            if (isRunning) {
              const lapsTotal = laps.reduce(function addLap(sum, lap) {
                return sum + lap;
              }, 0);
              setLaps([...laps, elapsedNow() - lapsTotal].slice(-maximumLaps));
              return;
            }
            setAccumulated(0);
            setLaps([]);
          }}
        >
          {isRunning ? messages.Lap : messages.Reset}
        </button>
        <button
          type="button"
          className={cn(iosFilledButtonClassName, isRunning && "bg-ios-red")}
          onClick={function startOrStop() {
            if (isRunning) {
              setAccumulated(elapsedNow());
              setStartedAt(null);
            } else {
              setStartedAt(performance.now());
            }
          }}
        >
          {isRunning ? messages.Stop : accumulated > 0 ? messages.Resume : messages.Start}
        </button>
      </div>
      {lapRows.length > 0 ? (
        <IosListSection className="px-0" header={messages.Laps}>
          {lapRows.toReversed().map(function renderLap(row: {
            readonly number: number;
            readonly lap: number;
            readonly split: number;
            readonly delta: number | undefined;
          }) {
            const isFastest = row.number - 1 === extremes.best;
            const isSlowest = row.number - 1 === extremes.worst;
            return (
              <li
                key={row.number}
                className="relative grid grid-cols-[1fr_auto] items-center gap-x-3 px-4 py-2.5 not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator"
              >
                <Text
                  as="span"
                  className={cn(
                    "text-ios-body",
                    isFastest ? "text-ios-green" : isSlowest ? "text-ios-red" : "text-ios-label",
                  )}
                >
                  {formatMessage(messages["Lap {number}"], { number: row.number })}
                  {isFastest ? ` · ${messages.Fastest}` : isSlowest ? ` · ${messages.Slowest}` : ""}
                </Text>
                <Text
                  as="span"
                  className={cn(
                    "text-right text-ios-body tabular-nums",
                    isFastest ? "text-ios-green" : isSlowest ? "text-ios-red" : "text-ios-label",
                  )}
                >
                  {formatStopwatch(row.lap)}
                </Text>
                <Text as="span" className="text-ios-footnote text-ios-secondary-label tabular-nums">
                  {`${messages.Split} ${formatStopwatch(row.split)}`}
                </Text>
                <Text
                  as="span"
                  className="text-right text-ios-footnote text-ios-secondary-label tabular-nums"
                >
                  {row.delta === undefined ? "" : deltaFormat.format(row.delta / 1_000)}
                </Text>
              </li>
            );
          })}
        </IosListSection>
      ) : null}
    </>
  );
}
