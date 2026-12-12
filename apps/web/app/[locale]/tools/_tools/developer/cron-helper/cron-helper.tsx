"use client";
import type { Locale } from "@workspace/i18n";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useId, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { CronParseResult } from "./cron-expression";
import type { CronHelperMessageKey } from "./cron-helper-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { consumeResult } from "../../../../../../lib/consume-result";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { parseCron } from "./cron-expression";
import { CronFieldRows } from "./cron-field-rows";
import { cronFieldLabels, cronPresets } from "./cron-labels";
import { CronNextRuns } from "./cron-next-runs";
import { describeCron } from "./describe-cron";

interface CronHelperProps {
  readonly locale: Locale;
  readonly messages: ToolMessages<CronHelperMessageKey>;
}

function describeError(
  result: Exclude<CronParseResult, { readonly ok: true }>,
  messages: ToolMessages<CronHelperMessageKey>,
) {
  const values = {
    token: result.token ?? "",
    field: result.field ? messages[cronFieldLabels[result.field]] : "",
  };
  switch (result.error) {
    case "field-count":
      return messages["Expressions need 5 fields, or 6 with seconds first."];
    case "unsupported-macro":
      return messages["@reboot runs at startup, so it has no schedule to preview."];
    case "invalid-value":
      return formatMessage(messages["“{token}” is not a valid value for {field}."], values);
    case "out-of-range":
      return formatMessage(messages["“{token}” is outside the allowed range for {field}."], values);
    case "invalid-step":
      return formatMessage(messages["“{token}” has an invalid step for {field}."], values);
    default:
      throw new RangeError("Unexpected error");
  }
}

export function CronHelper({ locale, messages }: CronHelperProps): React.JSX.Element {
  const [expression, setExpression] = useState("0 9 * * 1-5");
  const [description, setDescription] = useState<{
    readonly expression: string;
    readonly text: string;
  } | null>(null);
  const inputId = useId();
  const debouncedExpression = useDebouncedValue(expression.trim(), 150);
  const parsed = parseCron(debouncedExpression);
  const isValid = parsed.ok;
  const shownDescription =
    isValid && description?.expression === debouncedExpression ? description.text : "";

  useEffect(
    function describeExpression(): (() => void) | undefined {
      if (!isValid) return undefined;
      let isCurrent = true;
      consumeResult(describeCron(debouncedExpression, locale), function showDescription(text) {
        if (isCurrent) setDescription({ expression: debouncedExpression, text });
      }).catch(function clearDescription() {
        if (isCurrent) setDescription({ expression: debouncedExpression, text: "" });
      });
      return function ignoreStaleDescription() {
        isCurrent = false;
      };
    },
    [debouncedExpression, isValid, locale],
  );

  return (
    <>
      <IosListSection
        className="px-0"
        footer={
          parsed.ok ? (
            <Text as="span" aria-live="polite" className="text-ios-body text-ios-label">
              {shownDescription}
            </Text>
          ) : (
            <Text as="span" role="alert" className="text-ios-red">
              {debouncedExpression ? describeError(parsed, messages) : ""}
            </Text>
          )
        }
      >
        <li className="flex items-center gap-3 px-4 py-3">
          <label htmlFor={inputId} className="sr-only">
            {messages["Cron expression"]}
          </label>
          <input
            id={inputId}
            value={expression}
            spellCheck={false}
            autoCapitalize="none"
            autoCorrect="off"
            autoComplete="off"
            aria-invalid={!parsed.ok || undefined}
            className={cn(
              "min-w-0 flex-1 bg-transparent font-mono text-ios-title3 caret-ios-tint outline-none",
              parsed.ok ? "text-ios-label" : "text-ios-red",
            )}
            onChange={function updateExpression(event: {
              readonly currentTarget: { readonly value: string };
            }) {
              setExpression(event.currentTarget.value);
            }}
          />
          <ToolCopyButton label={messages.Copy} copiedLabel={messages.Copied} value={expression} />
        </li>
      </IosListSection>
      <section aria-label={messages.Presets} className="flex flex-col gap-2">
        <Text as="h2" className="px-5 text-ios-subheadline font-semibold text-ios-secondary-label">
          {messages.Presets}
        </Text>
        <div className="flex flex-wrap gap-2 px-1">
          {cronPresets.map(function renderPreset(preset) {
            return (
              <button
                key={preset.expression}
                type="button"
                aria-pressed={preset.expression === expression.trim()}
                className={cn(
                  iosChipButtonClassName,
                  preset.expression === expression.trim() && "bg-ios-tint text-white",
                )}
                onClick={function applyPreset() {
                  setExpression(preset.expression);
                }}
              >
                {messages[preset.label]}
              </button>
            );
          })}
        </div>
      </section>
      <CronFieldRows expression={expression} messages={messages} onChange={setExpression} />
      {parsed.ok ? (
        <CronNextRuns schedule={parsed.schedule} locale={locale} messages={messages} />
      ) : null}
    </>
  );
}
