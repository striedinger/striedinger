"use client";
import type * as React from "react";

import { ArrowUpDownIcon } from "@workspace/icons/arrow-up-down-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ContrastCheckerMessageKey } from "./contrast-checker-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ownKeys } from "../../../../../../lib/values";
import { contrastRatio, formatHex, parseColor, type Rgba } from "../shared/color";
import { ColorFieldRow } from "../shared/color-field-row";
import {
  formatRatio,
  getApcaLevel,
  measureContrast,
  suggestPassingColor,
  type AdjustedColor,
  type ApcaLevel,
  type WcagCriterionId,
} from "./contrast";
import { ContrastSuggestionRow } from "./contrast-suggestion-row";

interface ContrastCheckerProps {
  readonly messages: ToolMessages<ContrastCheckerMessageKey>;
}

const criterionLabels = {
  "normal-aa": ["Normal text", "AA"],
  "normal-aaa": ["Normal text", "AAA"],
  "large-aa": ["Large text", "AA"],
  "large-aaa": ["Large text", "AAA"],
  "ui-aa": ["UI components", "AA"],
} as const satisfies Record<WcagCriterionId, readonly [ContrastCheckerMessageKey, string]>;

const apcaLevelLabels = {
  "body-preferred": "Fluent body text",
  body: "Body text",
  large: "Large or bold text",
  headline: "Headlines only",
  "non-text": "Non-text elements",
  minimum: "Barely visible",
  fail: "Not readable",
} as const satisfies Record<ApcaLevel, ContrastCheckerMessageKey>;

const targets = {
  "4.5": "AA normal text (4.5:1)",
  "7": "AAA normal text (7:1)",
  "3": "AA large text and UI (3:1)",
} as const satisfies Record<string, ContrastCheckerMessageKey>;

type Target = keyof typeof targets;

const black: Rgba = { r: 0, g: 0, b: 0, alpha: 1 };
const white: Rgba = { r: 1, g: 1, b: 1, alpha: 1 };

export function ContrastChecker({ messages }: ContrastCheckerProps): React.JSX.Element {
  const [textHex, setTextHex] = useState("#5b6b7f");
  const [backgroundHex, setBackgroundHex] = useState("#f2f4f7");
  const [target, setTarget] = useState<Target>("4.5");
  const text = parseColor(textHex) ?? black;
  const background = parseColor(backgroundHex) ?? white;
  const result = measureContrast(text, background);
  const rating =
    result.ratio >= 7 ? messages.Excellent : result.ratio >= 4.5 ? messages.Good : messages.Poor;

  function describeSuggestion(adjusted: AdjustedColor) {
    const suggestion = suggestPassingColor(text, background, adjusted, Number(target));
    const source = adjusted === "text" ? text : background;
    if (!suggestion) return { hex: undefined, ratio: "", isUnchanged: false };
    return {
      hex: formatHex(suggestion),
      isUnchanged: suggestion === source,
      ratio: formatRatio(
        adjusted === "text"
          ? contrastRatio(suggestion, background)
          : contrastRatio(text, suggestion),
      ),
    };
  }

  const apcaLevel = getApcaLevel(result.apca);
  const apcaMagnitude = Math.abs(result.apca);
  const apcaStatus =
    apcaMagnitude >= 60 ? "positive" : apcaMagnitude >= 45 ? "warning" : "negative";
  const textSuggestion = describeSuggestion("text");
  const backgroundSuggestion = describeSuggestion("background");

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="flex flex-col gap-6">
        <IosListSection className="px-0">
          <ColorFieldRow label={messages["Text color"]} value={textHex} onChange={setTextHex} />
          <ColorFieldRow
            label={messages.Background}
            value={backgroundHex}
            onChange={setBackgroundHex}
          />
        </IosListSection>
        <button
          type="button"
          className={cn(iosChipButtonClassName, "gap-1.5 self-start [&_svg]:size-4")}
          onClick={function swapColors() {
            setTextHex(backgroundHex);
            setBackgroundHex(textHex);
          }}
        >
          <ArrowUpDownIcon aria-hidden="true" />
          {messages.Swap}
        </button>
        <section
          aria-label={messages.Preview}
          className="flex flex-col gap-3 rounded-ios-xl p-5 shadow-ios-raised"
          style={{ backgroundColor: backgroundHex, color: textHex }}
        >
          <p className="text-2xl leading-tight font-bold">{messages["Large text sample"]}</p>
          <p className="text-base leading-relaxed">
            {
              messages[
                "The quick brown fox jumps over the lazy dog. Readable text needs enough contrast with its background."
              ]
            }
          </p>
          <span className="flex items-center gap-3">
            <span
              className="rounded-full border-2 px-4 py-1.5 text-sm font-semibold"
              style={{ borderColor: textHex }}
            >
              {messages.Button}
            </span>
            <span
              aria-hidden="true"
              className="size-6 rounded-full border-2"
              style={{ borderColor: textHex }}
            />
          </span>
        </section>
      </div>
      <div className="flex flex-col gap-6">
        <div
          aria-live="polite"
          className="flex flex-col items-center gap-1 rounded-ios-xl bg-ios-grouped-cell px-4 py-5"
        >
          <Text as="span" className="text-ios-footnote text-ios-secondary-label">
            {messages["Contrast ratio"]}
          </Text>
          <Text as="span" className="text-ios-large-title font-bold text-ios-label tabular-nums">
            {formatRatio(result.ratio)}
          </Text>
          <Text as="span" className="text-ios-subheadline text-ios-secondary-label">
            {rating}
          </Text>
        </div>
        <IosListSection
          className="px-0"
          header="WCAG 2.2"
          footer={
            messages[
              "Large text is at least 24px, or 18.66px when bold. UI components include icons, borders, and focus rings."
            ]
          }
        >
          {result.criteria.map(function renderCriterion(criterion: {
            readonly id: "normal-aa" | "normal-aaa" | "large-aa" | "large-aaa" | "ui-aa";
            readonly minimum: 3 | 7 | 4.5;
            readonly passes: boolean;
          }) {
            const [subject, level] = criterionLabels[criterion.id];
            return (
              <IosValueRow
                key={criterion.id}
                label={`${messages[subject]} · ${level} (${String(criterion.minimum)}:1)`}
                value={criterion.passes ? messages.Pass : messages.Fail}
                status={criterion.passes ? "positive" : "negative"}
              />
            );
          })}
        </IosListSection>
        <IosListSection className="px-0" header={messages["APCA (WCAG 3 draft)"]}>
          <IosValueRow
            label={`${messages["Lightness contrast"]} · ${messages[apcaLevelLabels[apcaLevel]]}`}
            value={`Lc ${result.apca.toFixed(1)}`}
            status={apcaStatus}
          />
        </IosListSection>
        <IosListSection
          className="px-0"
          header={messages["Suggest a passing color"]}
          footer={messages["Adjusts OKLCH lightness only, keeping hue and chroma where possible."]}
        >
          <ToolSelectRow
            label={messages.Target}
            value={target}
            options={ownKeys(targets).map(function createOption(value) {
              return { value, label: messages[targets[value]] };
            })}
            onChange={setTarget}
          />
          <ContrastSuggestionRow
            label={messages["Adjust text color"]}
            applyLabel={messages.Apply}
            unavailableLabel={messages["No passing color at this hue"]}
            unchangedLabel={messages["Already passes"]}
            onApply={setTextHex}
            {...textSuggestion}
          />
          <ContrastSuggestionRow
            label={messages["Adjust background"]}
            applyLabel={messages.Apply}
            unavailableLabel={messages["No passing color at this hue"]}
            unchangedLabel={messages["Already passes"]}
            onApply={setBackgroundHex}
            {...backgroundSuggestion}
          />
        </IosListSection>
      </div>
    </div>
  );
}
