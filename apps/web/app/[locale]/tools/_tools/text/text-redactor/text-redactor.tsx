"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { TextRedactorMessageKey } from "./text-redactor-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { getNumberFormat } from "../../../../../../lib/intl-cache";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { hasText } from "../../../../../../lib/values";
import { useTimedWorkerComputation } from "../../developer/encoding-shared/use-timed-worker-computation";
import { DownloadTextButton } from "../shared/download-text-button";
import {
  compilePattern,
  redactText,
  sensitiveDataTypes,
  type DetectionRequest,
  type DetectionResult,
  type RedactionStyle,
  type SensitiveDataType,
} from "./redact-text";

interface TextRedactorProps {
  readonly locale: string;
  readonly messages: ToolMessages<TextRedactorMessageKey>;
}

const typeLabelKeys = {
  email: "Email addresses",
  phone: "Phone numbers",
  card: "Card numbers",
  iban: "IBANs",
  ssn: "ID numbers (SSN)",
  ip: "IP addresses",
  url: "URLs",
  date: "Dates",
  name: "Names",
  custom: "Custom terms",
} as const satisfies Record<SensitiveDataType, TextRedactorMessageKey>;

const maximumInputCharacters = 500_000;
const maximumReviewedMatches = 300;
const detectionTimeoutMilliseconds = 2_000;

function createDetectionWorker() {
  return new Worker(new URL("./redact-worker.ts", import.meta.url), { type: "module" });
}

async function loadDetectionFallback() {
  const { runDetection } = await import("./redact-text");
  return runDetection;
}

export function TextRedactor({ locale, messages }: TextRedactorProps): React.JSX.Element {
  const [input, setInput] = useState("");
  const [enabledTypes, setEnabledTypes] = useState<ReadonlySet<SensitiveDataType>>(
    new Set(
      sensitiveDataTypes.filter(function isOnByDefault(type) {
        return type !== "date" && type !== "url";
      }),
    ),
  );
  const [names, setNames] = useState("");
  const [customWords, setCustomWords] = useState("");
  const [customPattern, setCustomPattern] = useState("");
  const [style, setStyle] = useState<RedactionStyle>("labels");
  const [excludedIds, setExcludedIds] = useState<ReadonlySet<string>>(new Set());
  const text = useDebouncedValue(input, 200);
  const debouncedNames = useDebouncedValue(names, 300);
  const debouncedWords = useDebouncedValue(customWords, 300);
  const debouncedPattern = useDebouncedValue(customPattern, 300);
  const compiledPattern = customPattern ? compilePattern(customPattern) : undefined;
  const patternError = typeof compiledPattern === "string" ? compiledPattern : undefined;
  const detection = useTimedWorkerComputation<DetectionRequest, DetectionResult>({
    createWorker: createDetectionWorker,
    loadFallback: loadDetectionFallback,
    request: {
      customPattern: debouncedPattern,
      customWords: debouncedWords,
      enabledTypes: sensitiveDataTypes.filter(function isEnabled(type) {
        return enabledTypes.has(type);
      }),
      names: debouncedNames,
      text,
    },
    timeoutMilliseconds: detectionTimeoutMilliseconds,
  });
  const detectionStopped = detection.timedOut || detection.failed;
  const result = detectionStopped ? undefined : detection.response;
  const matches = result?.matches ?? [];
  const output = result ? redactText(result.text, matches, excludedIds, style) : "";
  const integer = getNumberFormat(locale, {});

  function toggleType(type: SensitiveDataType, enabled: boolean) {
    setEnabledTypes(function updateTypes(current) {
      const next = new Set(current);
      if (enabled) next.add(type);
      else next.delete(type);
      return next;
    });
  }

  function toggleMatch(id: string, redacted: boolean) {
    setExcludedIds(function updateExcluded(current) {
      const next = new Set(current);
      if (redacted) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2 lg:gap-5">
      <div className="flex min-w-0 flex-col gap-6">
        <ToolTextPane
          heading={messages.Input}
          value={input}
          maxLength={maximumInputCharacters}
          placeholder={messages["Paste text to redact"]}
          onChange={function updateInput(value) {
            setInput(value);
            setExcludedIds(new Set());
          }}
        />
        <IosListSection
          className="px-0"
          header={messages.Detect}
          footer={
            messages[
              "Card numbers are checked with the Luhn algorithm and IBANs with their checksum, so random digits are left alone."
            ]
          }
        >
          {sensitiveDataTypes.map(function renderType(type) {
            return (
              <IosSwitchRow
                key={type}
                label={messages[typeLabelKeys[type]]}
                checked={enabledTypes.has(type)}
                onCheckedChange={function setTypeEnabled(enabled) {
                  toggleType(type, enabled);
                }}
              />
            );
          })}
        </IosListSection>
        {enabledTypes.has("name") ? (
          <ToolTextPane
            heading={messages.Names}
            size="sm"
            value={names}
            placeholder={messages["One name per line"]}
            onChange={setNames}
          />
        ) : null}
        {enabledTypes.has("custom") ? (
          <IosListSection
            className="px-0"
            header={messages["Custom terms"]}
            footer={
              hasText(patternError) ? (
                <span className="text-ios-red">
                  {formatMessage(messages["Invalid regular expression: {error}"], {
                    error: patternError,
                  })}
                </span>
              ) : detection.timedOut ? (
                <span role="alert" className="text-ios-red">
                  {messages["The search took too long and was stopped. Try a simpler pattern."]}
                </span>
              ) : undefined
            }
          >
            <ToolTextInputRow
              label={messages.Words}
              value={customWords}
              placeholder={messages["Comma-separated"]}
              onChange={setCustomWords}
            />
            <ToolTextInputRow
              label={messages.Pattern}
              value={customPattern}
              monospace
              placeholder={messages["Regular expression"]}
              onChange={setCustomPattern}
            />
          </IosListSection>
        ) : null}
      </div>
      <div className="flex min-w-0 flex-col gap-6">
        <IosListSection className="px-0">
          <ToolSelectRow
            label={messages.Style}
            value={style}
            options={[
              { label: messages["Black bars"], value: "blocks" },
              { label: "[REDACTED]", value: "redacted" },
              { label: messages["Type labels"], value: "labels" },
              { label: messages["Partial (keep last 4)"], value: "partial" },
            ]}
            onChange={setStyle}
          />
        </IosListSection>
        <ToolTextPane
          heading={messages.Output}
          value={output}
          size="lg"
          action={
            <div className="flex items-center gap-2">
              <DownloadTextButton
                label={messages.Download}
                filename="redacted.txt"
                value={output}
              />
              <ToolCopyButton label={messages.Copy} copiedLabel={messages.Copied} value={output} />
            </div>
          }
          footer={
            <>
              <Text className="text-ios-footnote text-ios-secondary-label">
                {
                  messages[
                    "Automatic detection can miss things. Check the output before sharing it."
                  ]
                }
              </Text>
              <Text className="text-ios-footnote text-ios-secondary-label">
                {messages["Everything runs on this device. Nothing is uploaded."]}
              </Text>
            </>
          }
        />
        <div aria-live="polite">
          <IosListSection
            className="px-0"
            header={messages.Review}
            footer={
              matches.length > maximumReviewedMatches
                ? formatMessage(messages["Showing the first {count}."], {
                    count: integer.format(maximumReviewedMatches),
                  })
                : matches.length > 0
                  ? formatMessage(messages["{count} matches. Turn off any match to keep it."], {
                      count: integer.format(matches.length),
                    })
                  : undefined
            }
          >
            {matches.length > 0 ? (
              matches.slice(0, maximumReviewedMatches).map(function renderMatch(match) {
                return (
                  <IosSwitchRow
                    key={match.id}
                    label={`${messages[typeLabelKeys[match.type]]}: ${match.value}`}
                    checked={!excludedIds.has(match.id)}
                    onCheckedChange={function setRedacted(redacted) {
                      toggleMatch(match.id, redacted);
                    }}
                  />
                );
              })
            ) : (
              <li className="px-4 py-3">
                <Text className="text-ios-body text-ios-secondary-label">
                  {messages["Nothing to redact yet"]}
                </Text>
              </li>
            )}
          </IosListSection>
        </div>
      </div>
    </div>
  );
}
