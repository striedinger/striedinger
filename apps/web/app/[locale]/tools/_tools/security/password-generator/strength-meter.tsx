import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PasswordGeneratorMessageKey } from "./password-generator-messages";

import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { getNumberFormat } from "../../../../../../lib/intl-cache";
import { formatUnit } from "../../utilities/shared/format-units";
import { describeCrackTime, estimateCrackSeconds, getStrengthLevel } from "./password-strength";

interface StrengthMeterProps {
  entropy: number;
  locale: string;
  messages: ToolMessages<PasswordGeneratorMessageKey>;
}

const levelLabelKeys = ["Very weak", "Weak", "Fair", "Strong", "Very strong"] as const;
const levelColorClassNames = [
  "bg-ios-red",
  "bg-ios-orange",
  "bg-ios-yellow",
  "bg-ios-green",
  "bg-ios-green",
];
const segmentIndexes = [0, 1, 2, 3, 4] as const;

/** Strength from bits of entropy, with the estimated time a fast offline attack would need. */
export function StrengthMeter({ entropy, locale, messages }: StrengthMeterProps) {
  const level = getStrengthLevel(entropy);
  const crackTime = describeCrackTime(estimateCrackSeconds(entropy));
  let crackLabel: string;
  if (crackTime.kind === "instant") crackLabel = messages.Instantly;
  else if (crackTime.kind === "centuries") crackLabel = messages.Centuries;
  else crackLabel = formatUnit(locale, crackTime.value, crackTime.unit);

  return (
    <div className="flex flex-col gap-2">
      <div
        role="meter"
        aria-label={messages.Strength}
        aria-valuemin={0}
        aria-valuemax={4}
        aria-valuenow={level}
        aria-valuetext={messages[levelLabelKeys[level]]}
        className="grid grid-cols-5 gap-1"
      >
        {segmentIndexes.map(function renderSegment(segment) {
          return (
            <span
              key={segment}
              className={cn(
                "h-1.5 rounded-full",
                segment <= level ? levelColorClassNames[level] : "bg-ios-fill",
              )}
            />
          );
        })}
      </div>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 text-ios-footnote">
        <Text as="span" className="font-semibold text-ios-label">
          {messages[levelLabelKeys[level]]}
        </Text>
        <Text as="span" className="text-ios-secondary-label tabular-nums">
          {formatMessage(messages["{bits} bits of entropy"], {
            bits: getNumberFormat(locale, { maximumFractionDigits: 0 }).format(entropy),
          })}
        </Text>
      </div>
      <Text className="text-ios-footnote text-ios-secondary-label">
        {`${messages["Time to crack"]}: ${crackLabel}`}
      </Text>
    </div>
  );
}
