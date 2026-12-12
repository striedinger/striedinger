"use client";
import type * as React from "react";

import { ShareUpIcon } from "@workspace/icons/share-up-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ShareOutcome } from "./share-result";
import type { SudokuDifficulty, SudokuLabels } from "./types";

import { iosFilledButtonClassName } from "../../../components/ios/ios-button-styles";

interface CompletionCardProps {
  readonly date: string;
  readonly difficulty: SudokuDifficulty;
  readonly elapsedTime: string;
  readonly inputCount: number;
  readonly labels: SudokuLabels;
  readonly localizedDate: string;
  readonly minimumInputCount: number;
  readonly score: number;
}

type ShareState = "idle" | "sharing" | ShareOutcome | "error";

export function CompletionCard({
  date,
  difficulty,
  elapsedTime,
  inputCount,
  labels,
  localizedDate,
  minimumInputCount,
  score,
}: CompletionCardProps): React.JSX.Element {
  const [shareState, setShareState] = useState<ShareState>("idle");

  async function shareResult() {
    setShareState("sharing");

    try {
      const { shareSudokuResult } = await import("./share-result");
      const outcome = await shareSudokuResult({
        date,
        difficulty,
        elapsedTime,
        inputCount,
        labels,
        localizedDate,
        minimumInputCount,
        score,
      });
      setShareState(outcome);
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") {
        setShareState("idle");
        return;
      }

      setShareState("error");
    }
  }

  function handleShare() {
    void shareResult();
  }

  const statusMessage = getStatusMessage(shareState, labels);

  return (
    <section
      aria-live="polite"
      className="absolute inset-0 z-30 flex animate-in flex-col justify-center gap-[clamp(0.5rem,3cqh,1rem)] overflow-y-auto rounded-ios-xl bg-ios-grouped-cell/80 p-[clamp(1rem,5cqw,1.5rem)] backdrop-blur-[16px] duration-500 zoom-in-95 fade-in motion-reduce:animate-none"
    >
      <div className="flex flex-col gap-0.5">
        <Text as="h2" className="text-ios-title2 font-bold text-ios-label">
          {labels.completed}
        </Text>
        <Text className="text-ios-subheadline text-ios-secondary-label">
          {labels.difficulty[difficulty]} · {localizedDate}
        </Text>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-0.5 rounded-ios-lg bg-ios-grouped-background px-3.5 py-2.5">
          <Text className="text-ios-footnote text-ios-secondary-label">{labels.time}</Text>
          <Text
            family="rounded"
            className="text-[clamp(22px,7cqw,34px)] leading-tight font-bold text-ios-label tabular-nums"
          >
            {elapsedTime}
          </Text>
        </div>
        <div className="flex flex-col gap-0.5 rounded-ios-lg bg-ios-grouped-background px-3.5 py-2.5">
          <Text className="text-ios-footnote text-ios-secondary-label">{labels.score}</Text>
          <Text
            family="rounded"
            className="text-[clamp(22px,7cqw,34px)] leading-tight font-bold text-ios-tint tabular-nums"
          >
            {score}/100
          </Text>
        </div>
      </div>
      <Text className="text-ios-footnote text-ios-secondary-label">
        {labels.scoreInputs
          .replace("{count}", String(inputCount))
          .replace("{minimum}", String(minimumInputCount))}
      </Text>
      <button
        type="button"
        disabled={shareState === "sharing"}
        className={cn(iosFilledButtonClassName, "shrink-0")}
        onClick={handleShare}
      >
        <ShareUpIcon />
        {shareState === "sharing" ? labels.sharing : labels.share}
      </button>
      {statusMessage ? (
        <Text
          className={
            shareState === "error"
              ? "text-ios-footnote text-ios-red"
              : "text-ios-footnote text-ios-secondary-label"
          }
        >
          {statusMessage}
        </Text>
      ) : null}
    </section>
  );
}

function getStatusMessage(shareState: ShareState, labels: SudokuLabels): string {
  switch (shareState) {
    case "shared":
      return labels.shared;
    case "downloaded":
      return labels.shareDownloaded;
    case "error":
      return labels.shareError;
    case "idle":
    case "sharing":
      return "";
    default:
      throw new RangeError("Unexpected shareState");
  }
}
