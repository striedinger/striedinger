"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";
import { useId } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { MergeEntry } from "./merge-entry";
import type { PdfMergeMessageKey } from "./pdf-merge-messages";

import { PdfPasswordSection } from "../shared/pdf-password-section";

interface MergeEntryControlsProps {
  readonly entry: MergeEntry;
  readonly messages: ToolMessages<PdfMergeMessageKey>;
  readonly onRangeChange: (range: string) => void;
  readonly onUnlock: (password: string) => void;
}

export function MergeEntryControls<Props extends MergeEntryControlsProps>({
  entry,
  messages,
  onRangeChange,
  onUnlock,
}: Readonly<Props>): React.JSX.Element | null {
  const inputId = useId();
  const { state } = entry;

  if (state.status === "locked") {
    return (
      <PdfPasswordSection
        incorrect={state.incorrect}
        labels={{
          description: messages["This PDF is encrypted. Enter its password to open it."],
          incorrect: messages["That password is incorrect."],
          password: messages["PDF password"],
          unlock: messages["Unlock PDF"],
        }}
        onUnlock={onUnlock}
      />
    );
  }
  if (state.status === "error") {
    return (
      <Text role="alert" className="text-ios-footnote text-ios-red">
        {messages["This file could not be read."]}
      </Text>
    );
  }
  if (state.status === "reading") {
    return (
      <Text className="text-ios-footnote text-ios-secondary-label">{messages["Opening PDF…"]}</Text>
    );
  }
  if (entry.kind === "image") return null;
  return (
    <span className="flex flex-col gap-1">
      <label htmlFor={inputId} className="sr-only">
        {messages["Pages to include"]}
      </label>
      <input
        id={inputId}
        value={entry.range}
        placeholder={messages["All pages"]}
        inputMode="numeric"
        autoComplete="off"
        aria-invalid={entry.rangeError !== "" || undefined}
        className="h-8 w-full max-w-56 rounded-ios-sm bg-ios-tertiary-fill px-2.5 text-ios-subheadline text-ios-label tabular-nums caret-ios-tint outline-none placeholder:text-ios-tertiary-label focus-visible:ring-2 focus-visible:ring-ios-tint/40"
        onChange={function changeRange(event: {
          readonly currentTarget: { readonly value: string };
        }) {
          onRangeChange(event.currentTarget.value);
        }}
      />
      {entry.rangeError ? (
        <Text role="alert" className="text-ios-footnote text-ios-red">
          {entry.rangeError}
        </Text>
      ) : null}
    </span>
  );
}
