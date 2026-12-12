"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useEffect, useRef, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { DuplicateFilesMessageKey } from "./duplicate-files-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { consumeResult } from "../../../../../../lib/consume-result";
import { getNumberFormat } from "../../../../../../lib/intl-cache";
import { formatFileSize } from "../shared/format-file-size";
import { compareBlobs, hashBlob } from "./find-duplicates";

interface FileComparerProps {
  readonly locale: string;
  readonly messages: ToolMessages<DuplicateFilesMessageKey>;
}

interface Comparison {
  readonly context: {
    readonly first: Readonly<Uint8Array>;
    readonly second: Readonly<Uint8Array>;
    readonly start: number;
  } | null;
  readonly difference: number | null;
  readonly hashes: readonly [string, string];
}

const contextBefore = 16;
const contextLength = 32;

export function FileComparer({ locale, messages }: FileComparerProps): React.JSX.Element {
  const [first, setFirst] = useState<File | null>(null);
  const [second, setSecond] = useState<File | null>(null);
  const [comparison, setComparison] = useState<Comparison | null>(null);
  const [failed, setFailed] = useState(false);
  const comparedRef = useRef<readonly [File, File] | null>(null);

  useEffect(
    function compareFiles(): (() => void) | undefined {
      if (!first || !second) return undefined;
      const compared = comparedRef.current;
      if (compared?.[0] === first && compared[1] === second) return undefined;
      let isCurrent = true;
      async function run(left: File, right: File): Promise<Comparison> {
        const difference = await compareBlobs(left, right);
        const { createSHA256 } = await import("hash-wasm");
        const [leftHasher, rightHasher] = await Promise.all([createSHA256(), createSHA256()]);
        const hashes: [string, string] = [
          await hashBlob(left, leftHasher),
          await hashBlob(right, rightHasher),
        ];
        if (difference === null) return { context: null, difference, hashes };
        const start = Math.max(0, difference - contextBefore);
        const [leftBytes, rightBytes] = await Promise.all([
          left.slice(start, start + contextLength).arrayBuffer(),
          right.slice(start, start + contextLength).arrayBuffer(),
        ]);
        return {
          context: { first: new Uint8Array(leftBytes), second: new Uint8Array(rightBytes), start },
          difference,
          hashes,
        };
      }
      queueMicrotask(function resetComparison() {
        if (!isCurrent) return;
        setComparison(null);
        setFailed(false);
      });
      consumeResult(run(first, second), function showComparison(result) {
        if (!isCurrent) return;
        comparedRef.current = [first, second];
        setComparison(result);
      }).catch(function showFailure() {
        if (!isCurrent) return;
        comparedRef.current = [first, second];
        setFailed(true);
      });
      return function cancelComparison() {
        isCurrent = false;
      };
    },
    [first, second],
  );

  const numberFormat = getNumberFormat(locale, {});
  const sizeDifference = first && second ? Math.abs(first.size - second.size) : 0;
  const isPrefixDifference =
    comparison?.difference !== null &&
    comparison?.difference !== undefined &&
    first !== null &&
    second !== null &&
    comparison.difference === Math.min(first.size, second.size);

  const slots = [
    { file: first, label: messages["First File"], onFile: setFirst },
    { file: second, label: messages["Second File"], onFile: setSecond },
  ] as const;

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 lg:grid-cols-2">
        {slots.map(function renderSlot(slot) {
          return (
            <IosListSection key={slot.label} className="px-0" header={slot.label}>
              <li className="flex min-h-16 items-center justify-between gap-3 px-4 py-2.5">
                <span className="flex min-w-0 flex-col">
                  <Text as="span" numberOfLines={1} className="text-ios-body text-ios-label">
                    {slot.file?.name ?? "—"}
                  </Text>
                  <Text
                    as="span"
                    className="text-ios-footnote text-ios-secondary-label tabular-nums"
                  >
                    {slot.file
                      ? `${formatFileSize(slot.file.size, locale)} · ${numberFormat.format(slot.file.size)} B`
                      : null}
                  </Text>
                </span>
                <ToolFileButton
                  accept="*/*"
                  label={slot.file ? messages["Choose Another"] : messages["Choose File"]}
                  onFiles={function chooseFile(files) {
                    const [chosen] = files;
                    if (chosen) slot.onFile(chosen);
                  }}
                />
              </li>
            </IosListSection>
          );
        })}
      </div>
      {first && second ? (
        <section aria-live="polite" className="flex flex-col gap-4">
          <Text
            className={cn(
              "px-5 text-ios-title3 font-semibold",
              failed
                ? "text-ios-red"
                : comparison?.difference === null
                  ? "text-ios-green"
                  : "text-ios-label",
            )}
          >
            {failed
              ? messages["This file could not be read."]
              : comparison
                ? comparison.difference === null
                  ? messages["The files are identical."]
                  : isPrefixDifference
                    ? formatMessage(
                        messages["One file is {count} bytes longer; the rest is identical."],
                        {
                          count: numberFormat.format(sizeDifference),
                        },
                      )
                    : formatMessage(messages["The files differ at byte {offset}."], {
                        offset: `${numberFormat.format(comparison.difference)} (0x${comparison.difference.toString(16).toUpperCase()})`,
                      })
                : messages["Comparing…"]}
          </Text>
          {comparison?.context ? (
            <div className="flex flex-col gap-1.5">
              <Text
                as="h2"
                className="px-5 text-ios-subheadline font-semibold text-ios-secondary-label"
              >
                {messages["Bytes around the first difference"]}
              </Text>
              <div className="overflow-x-auto rounded-ios-xl bg-ios-grouped-cell px-4 py-3 font-mono text-ios-caption1 leading-6">
                {[comparison.context.first, comparison.context.second].map(
                  function renderBytes(bytes, rowIndex) {
                    const context = comparison.context;
                    return (
                      <div
                        key={rowIndex === 0 ? "first" : "second"}
                        className="flex gap-3 whitespace-pre"
                      >
                        <span className="text-ios-tertiary-label">
                          {rowIndex === 0 ? "A" : "B"}
                        </span>
                        <span className="text-ios-tertiary-label">
                          {(context?.start ?? 0).toString(16).toUpperCase().padStart(8, "0")}
                        </span>
                        <span className="flex">
                          {Array.from({ length: contextLength }, function renderByte(_, index) {
                            const byte = bytes[index];
                            const offset = (context?.start ?? 0) + index;
                            const isDifferent = context?.first[index] !== context?.second[index];
                            return (
                              <span
                                key={offset}
                                className={cn(
                                  "w-6 text-center",
                                  isDifferent
                                    ? "rounded-ios-xs bg-ios-red/20 font-semibold text-ios-red"
                                    : "text-ios-label",
                                )}
                              >
                                {byte === undefined
                                  ? "  "
                                  : byte.toString(16).toUpperCase().padStart(2, "0")}
                              </span>
                            );
                          })}
                        </span>
                      </div>
                    );
                  },
                )}
              </div>
            </div>
          ) : null}
          {comparison ? (
            <IosListSection className="px-0" header="SHA-256">
              <ToolCopyValueRow
                label={messages["First File"]}
                value={comparison.hashes[0]}
                monospace
                copyLabel="SHA-256"
                copiedLabel={messages.Copied}
              />
              <ToolCopyValueRow
                label={messages["Second File"]}
                value={comparison.hashes[1]}
                monospace
                copyLabel="SHA-256"
                copiedLabel={messages.Copied}
              />
            </IosListSection>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
