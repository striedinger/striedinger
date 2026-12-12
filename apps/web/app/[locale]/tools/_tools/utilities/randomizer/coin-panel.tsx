"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { RandomizerMessageKey } from "./randomizer-messages";

import {
  iosChipButtonClassName,
  iosFilledButtonClassName,
} from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { getNumberFormat } from "../../../../../../lib/intl-cache";
import { randomBelow } from "./secure-random";

interface CoinPanelProps {
  readonly locale: string;
  readonly messages: ToolMessages<RandomizerMessageKey>;
}

type CoinSide = "heads" | "tails";

interface CoinFlip {
  readonly id: string;
  readonly side: CoinSide;
}

const maximumFlipsShown = 100;

function getStreak(flips: readonly CoinFlip[]) {
  const [latest] = flips;
  if (!latest) return 0;
  const end = flips.findIndex(function differs(flip) {
    return flip.side !== latest.side;
  });
  return end === -1 ? flips.length : end;
}

export function CoinPanel({ locale, messages }: CoinPanelProps): React.JSX.Element {
  const [flips, setFlips] = useState<CoinFlip[]>([]);
  const [totals, setTotals] = useState({ heads: 0, tails: 0 });
  const numberFormat = getNumberFormat(locale, {});
  const percentFormat = getNumberFormat(locale, { style: "percent", maximumFractionDigits: 1 });
  const latest = flips[0];
  const flipCount = totals.heads + totals.tails;
  const streak = getStreak(flips);
  const sideLabels = { heads: messages.Heads, tails: messages.Tails } as const;
  const coinRef = useRef<HTMLDivElement>(null);

  function flip() {
    const side: CoinSide = randomBelow(2) === 0 ? "heads" : "tails";
    setFlips([{ id: crypto.randomUUID(), side }, ...flips].slice(0, maximumFlipsShown));
    setTotals({ ...totals, [side]: totals[side] + 1 });
    if (!globalThis.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      coinRef.current?.animate(
        [
          { transform: "rotateY(0deg) scale(1)" },
          { transform: "rotateY(900deg) scale(1.08)" },
          { transform: "rotateY(1080deg) scale(1)" },
        ],
        { duration: 600, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
      );
    }
  }

  function formatShare(count: number) {
    const share = flipCount === 0 ? "" : ` · ${percentFormat.format(count / flipCount)}`;
    return `${numberFormat.format(count)}${share}`;
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col items-center gap-4 py-4">
        <div
          ref={coinRef}
          aria-hidden="true"
          className={cn(
            "flex size-36 items-center justify-center rounded-full text-ios-title1 font-bold shadow-ios-button",
            latest?.side === "tails" ? "bg-ios-gray text-white" : "bg-ios-yellow text-ios-label",
          )}
        >
          {latest ? sideLabels[latest.side].slice(0, 1) : "?"}
        </div>
        <output aria-live="polite" className="text-ios-title2 font-bold text-ios-label">
          {latest ? sideLabels[latest.side] : null}
        </output>
        {streak > 1 ? (
          <Text className="text-ios-subheadline text-ios-secondary-label">
            {formatMessage(messages["{count} in a row"], { count: numberFormat.format(streak) })}
          </Text>
        ) : null}
      </div>
      <button type="button" className={iosFilledButtonClassName} onClick={flip}>
        {messages.Flip}
      </button>
      {flipCount > 0 ? (
        <>
          <IosListSection className="px-0">
            <IosValueRow label={messages.Flips} value={numberFormat.format(flipCount)} />
            <IosValueRow label={messages.Heads} value={formatShare(totals.heads)} />
            <IosValueRow label={messages.Tails} value={formatShare(totals.tails)} />
          </IosListSection>
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap gap-1.5 px-4">
              {flips.map(function renderFlip(entry) {
                return (
                  <span
                    key={entry.id}
                    title={sideLabels[entry.side]}
                    className={cn(
                      "flex size-6 items-center justify-center rounded-full text-ios-caption2 font-bold",
                      entry.side === "tails"
                        ? "bg-ios-gray text-white"
                        : "bg-ios-yellow text-ios-label",
                    )}
                  >
                    {sideLabels[entry.side].slice(0, 1)}
                  </span>
                );
              })}
            </div>
            <button
              type="button"
              className={cn(iosChipButtonClassName, "self-center")}
              onClick={function clearFlips() {
                setFlips([]);
                setTotals({ heads: 0, tails: 0 });
              }}
            >
              {messages.Clear}
            </button>
          </div>
        </>
      ) : null}
    </div>
  );
}
