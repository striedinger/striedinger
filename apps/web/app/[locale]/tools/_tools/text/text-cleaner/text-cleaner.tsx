"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { TextCleanerMessageKey } from "./text-cleaner-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolCopyButton } from "../../../../../../components/tools/tool-copy-button";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { useDebouncedValue } from "../../../../../../lib/tools/use-debounced-value";
import { createRandomSeed, createSeededRandom } from "../shared/seeded-random";
import {
  cleanText,
  cleaningOperationIds,
  defaultCleaningOptions,
  splitLines,
  type CleaningOperationId,
  type CleaningStep,
} from "./clean-text";
import { CleaningStepOptions } from "./cleaning-step-options";
import { CleaningStepRow } from "./cleaning-step-row";

interface TextCleanerProps {
  readonly locale: string;
  readonly messages: ToolMessages<TextCleanerMessageKey>;
}

const operationLabelKeys = {
  removeInvisible: "Remove invisible characters",
  stripHtml: "Strip HTML tags",
  trim: "Trim lines",
  collapseSpaces: "Collapse extra spaces",
  quotes: "Quotes and dashes",
  removeEmpty: "Remove empty lines",
  dedupe: "Remove duplicate lines",
  sort: "Sort lines",
  reverse: "Reverse lines",
  shuffle: "Shuffle lines",
  joinLines: "Join lines",
  lineNumbers: "Line numbers",
} as const satisfies Record<CleaningOperationId, TextCleanerMessageKey>;

const operationsWithOptions = new Set<CleaningOperationId>([
  "dedupe",
  "sort",
  "quotes",
  "shuffle",
  "joinLines",
  "lineNumbers",
]);
const initiallyEnabled = new Set<CleaningOperationId>(["trim", "removeEmpty"]);
const maximumInputCharacters = 2_000_000;

function stripHtmlTags(html: string) {
  return new DOMParser().parseFromString(html, "text/html").body.textContent;
}

export function TextCleaner({ locale, messages }: TextCleanerProps): React.JSX.Element {
  const [input, setInput] = useState("");
  const [steps, setSteps] = useState<CleaningStep[]>(function createSteps() {
    return cleaningOperationIds.map(function createStep(id) {
      return { enabled: initiallyEnabled.has(id), id };
    });
  });
  const [options, setOptions] = useState(defaultCleaningOptions);
  const [shuffleSeed, setShuffleSeed] = useState(1);
  const debouncedInput = useDebouncedValue(input, 150);
  const output = cleanText(debouncedInput, steps, options, {
    locale,
    random: createSeededRandom(shuffleSeed),
    stripHtml: stripHtmlTags,
  });

  function updateStep(index: number, enabled: boolean) {
    setSteps(function toggleStep<Item extends CleaningStep>(current: readonly Readonly<Item>[]) {
      return current.map(function updateEnabled(step, stepIndex) {
        return stepIndex === index ? { ...step, enabled } : step;
      });
    });
    if (enabled && steps[index]?.id === "shuffle") setShuffleSeed(createRandomSeed());
  }

  function reshuffle() {
    setShuffleSeed(createRandomSeed());
  }

  function moveStep(index: number, offset: number) {
    setSteps(function reorder<Item extends CleaningStep>(current: readonly Readonly<Item>[]) {
      const next = [...current];
      const [moved] = next.splice(index, 1);
      if (moved) next.splice(index + offset, 0, moved);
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
          placeholder={messages["Paste lines of text to clean up"]}
          onChange={setInput}
          action={
            <button
              type="button"
              className={iosChipButtonClassName}
              disabled={!input}
              onClick={function clearInput() {
                setInput("");
              }}
            >
              {messages.Clear}
            </button>
          }
        />
        <IosListSection
          className="px-0"
          header={messages.Steps}
          footer={messages["Steps run from top to bottom. Turn steps on, then reorder them."]}
        >
          {steps.map(function renderStep(step, index) {
            return (
              <CleaningStepRow
                key={step.id}
                checked={step.enabled}
                label={messages[operationLabelKeys[step.id]]}
                moveUpLabel={messages["Move up"]}
                moveDownLabel={messages["Move down"]}
                onCheckedChange={function toggleStep(enabled) {
                  updateStep(index, enabled);
                }}
                onMoveUp={
                  index > 0
                    ? function moveUp() {
                        moveStep(index, -1);
                      }
                    : undefined
                }
                onMoveDown={
                  index < steps.length - 1
                    ? function moveDown() {
                        moveStep(index, 1);
                      }
                    : undefined
                }
              >
                {operationsWithOptions.has(step.id) ? (
                  <CleaningStepOptions
                    messages={messages}
                    operation={step.id}
                    options={options}
                    onChange={setOptions}
                    onReshuffle={reshuffle}
                  />
                ) : null}
              </CleaningStepRow>
            );
          })}
        </IosListSection>
      </div>
      <ToolTextPane
        heading={messages.Output}
        value={output}
        size="lg"
        action={
          <div className="flex items-center gap-2">
            <button
              type="button"
              className={iosChipButtonClassName}
              disabled={!output || output === input}
              onClick={function useOutputAsInput() {
                setInput(output);
              }}
            >
              {messages["Use as Input"]}
            </button>
            <ToolCopyButton label={messages.Copy} copiedLabel={messages.Copied} value={output} />
          </div>
        }
        footer={
          <>
            <Text
              aria-live="polite"
              className="text-ios-footnote text-ios-secondary-label tabular-nums"
            >
              {formatMessage(messages["{before} lines → {after} lines"], {
                after: splitLines(output).length,
                before: splitLines(debouncedInput).length,
              })}
            </Text>
            <Text className="text-ios-footnote text-ios-secondary-label">
              {messages["Everything runs on this device. Nothing is uploaded."]}
            </Text>
          </>
        }
      />
    </div>
  );
}
