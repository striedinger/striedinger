"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useEffect, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { OtpSettings } from "./totp";
import type { TotpGeneratorMessageKey } from "./totp-generator-messages";

import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { consumeResult } from "../../../../../../lib/consume-result";
import { getNumberFormat } from "../../../../../../lib/intl-cache";
import { useNow } from "../../utilities/shared/use-now";
import { base32ToBytes } from "../shared/byte-encoding";
import { generateHotp, getTimeStep } from "./totp";

interface TotpCodeDisplayProps {
  readonly locale: string;
  readonly messages: ToolMessages<TotpGeneratorMessageKey>;
  readonly secret: string;
  readonly settings: OtpSettings;
}

interface ComputedCodes {
  readonly current: string;
  readonly key: string;
  readonly next: string;
}

const ringRadius = 26;
const ringCircumference = 2 * Math.PI * ringRadius;

function groupDigits(code: string) {
  const middle = Math.ceil(code.length / 2);
  return `${code.slice(0, middle)} ${code.slice(middle)}`;
}

export function TotpCodeDisplay({
  locale,
  messages,
  secret,
  settings,
}: TotpCodeDisplayProps): React.JSX.Element {
  const now = useNow(1_000);
  const [codes, setCodes] = useState<ComputedCodes | undefined>();
  const { algorithm, digits, period } = settings;
  const epochSeconds = Math.floor(now / 1_000);
  const step = now ? getTimeStep(epochSeconds, period) : -1;
  const requestKey = `${secret}|${algorithm}|${String(digits)}|${String(period)}|${String(step)}`;
  const secondsLeft = period - (epochSeconds % period);
  const visibleCodes = codes?.key === requestKey ? codes : undefined;

  useEffect(
    function computeCodes(): (() => void) | undefined {
      const bytes = base32ToBytes(secret);
      if (!bytes || step < 0) return undefined;
      let cancelled = false;
      void consumeResult(
        Promise.all([
          generateHotp(bytes, step, digits, algorithm),
          generateHotp(bytes, step + 1, digits, algorithm),
        ]),
        function storeCodes([current, next]: readonly [string, string]) {
          if (!cancelled) setCodes({ key: requestKey, current, next });
        },
      );
      return function cancelCodes() {
        cancelled = true;
      };
    },
    [algorithm, digits, requestKey, secret, step],
  );

  return (
    <div className="flex flex-col items-center gap-4 rounded-ios-xl bg-ios-grouped-cell p-5">
      <Text className="text-ios-subheadline text-ios-secondary-label">
        {messages["Current code"]}
      </Text>
      <div className="flex items-center gap-4">
        <output
          aria-live="off"
          className="font-mono text-ios-large-title font-bold text-ios-label tabular-nums"
        >
          {visibleCodes ? groupDigits(visibleCodes.current) : "– – –"}
        </output>
        <svg viewBox="0 0 64 64" className="size-12 -rotate-90" aria-hidden="true">
          <circle
            cx="32"
            cy="32"
            r={ringRadius}
            fill="none"
            strokeWidth="6"
            className="stroke-ios-fill"
          />
          <circle
            cx="32"
            cy="32"
            r={ringRadius}
            fill="none"
            strokeWidth="6"
            strokeLinecap="round"
            strokeDasharray={ringCircumference}
            strokeDashoffset={
              now ? ringCircumference * (1 - secondsLeft / period) : ringCircumference
            }
            className={secondsLeft <= 5 ? "stroke-ios-red" : "stroke-ios-tint"}
          />
        </svg>
      </div>
      {now ? (
        <Text className="text-ios-footnote text-ios-secondary-label tabular-nums">
          {formatMessage(messages["{seconds} s left"], {
            seconds: getNumberFormat(locale, {}).format(secondsLeft),
          })}
        </Text>
      ) : null}
      <ToolCopyButton
        label={messages.Copy}
        copiedLabel={messages.Copied}
        value={visibleCodes?.current ?? ""}
      />
      {visibleCodes ? (
        <Text className="text-ios-footnote text-ios-secondary-label">
          {`${messages["Next code"]}: `}
          <Text as="span" family="mono" className="tabular-nums">
            {groupDigits(visibleCodes.next)}
          </Text>
        </Text>
      ) : null}
    </div>
  );
}
