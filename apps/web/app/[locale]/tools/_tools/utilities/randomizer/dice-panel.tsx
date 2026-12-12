"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { DiceRoll } from "./dice";
import type { HistoryEntry } from "./random-history";
import type { RandomizerMessageKey } from "./randomizer-messages";

import {
  iosChipButtonClassName,
  iosFilledButtonClassName,
} from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { getNumberFormat } from "../../../../../../lib/intl-cache";
import { parseDiceNotation, rollDice } from "./dice";
import { prependHistory } from "./history-limit";
import { RandomHistory } from "./random-history";

interface DicePanelProps {
  readonly locale: string;
  readonly messages: ToolMessages<RandomizerMessageKey>;
}

const presetNotations = ["d4", "d6", "2d6", "d8", "d10", "d12", "d20", "d100"] as const;

function describeRoll(roll: DiceRoll, numberFormat: Intl.NumberFormat) {
  const terms = roll.rolls.map(function describeTerm(term, index) {
    const values = term.values.map(function formatValue(value) {
      return numberFormat.format(value);
    });
    const sign = term.sign < 0 ? "− " : index > 0 ? "+ " : "";
    return `${sign}[${values.join(", ")}]`;
  });
  if (roll.modifier) {
    terms.push(`${roll.modifier < 0 ? "−" : "+"} ${numberFormat.format(Math.abs(roll.modifier))}`);
  }
  return terms.join(" ");
}

export function DicePanel({ locale, messages }: DicePanelProps): React.JSX.Element {
  const [notation, setNotation] = useState("2d6");
  const [roll, setRoll] = useState<DiceRoll | undefined>();
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const formula = parseDiceNotation(notation);
  const numberFormat = getNumberFormat(locale, {});

  function rollNotation(nextNotation: string) {
    const nextFormula = parseDiceNotation(nextNotation);
    if (!nextFormula) return;
    const nextRoll = rollDice(nextFormula);
    setRoll(nextRoll);
    setHistory(
      prependHistory(
        history,
        numberFormat.format(nextRoll.total),
        `${nextRoll.formula} · ${describeRoll(nextRoll, numberFormat)}`,
      ),
    );
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap justify-center gap-2">
        {presetNotations.map(function renderPreset(preset) {
          return (
            <button
              key={preset}
              type="button"
              className={cn(iosChipButtonClassName, "font-mono")}
              onClick={function rollPreset() {
                setNotation(preset);
                rollNotation(preset);
              }}
            >
              {preset}
            </button>
          );
        })}
      </div>
      <IosListSection
        className="px-0"
        footer={
          formula || !notation.trim()
            ? messages["Such as 3d6+2, d20, or 2d10-1. Up to 100 dice."]
            : messages["This isn’t valid dice notation."]
        }
      >
        <ToolTextInputRow
          label={messages["Dice notation"]}
          monospace
          value={notation}
          onChange={setNotation}
        />
      </IosListSection>
      <button
        type="button"
        className={iosFilledButtonClassName}
        disabled={!formula}
        onClick={function rollCurrent() {
          rollNotation(notation);
        }}
      >
        {messages.Roll}
      </button>
      {roll ? (
        <div className="flex flex-col items-center gap-2 rounded-ios-xl bg-ios-grouped-cell p-5">
          <Text className="text-ios-subheadline text-ios-secondary-label">
            {`${messages.Total} · ${roll.formula}`}
          </Text>
          <output
            aria-live="polite"
            className="text-ios-large-title font-bold text-ios-label tabular-nums"
          >
            {numberFormat.format(roll.total)}
          </output>
          <Text className="text-center font-mono text-ios-footnote wrap-anywhere text-ios-secondary-label">
            {describeRoll(roll, numberFormat)}
          </Text>
        </div>
      ) : null}
      <RandomHistory
        heading={messages.History}
        clearLabel={messages.Clear}
        entries={history}
        onClear={function clearHistory() {
          setHistory([]);
        }}
      />
    </div>
  );
}
