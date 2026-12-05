"use client";

import { Text } from "@workspace/ui/components/text";
import { useId, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PdfOrganizeMessageKey } from "./pdf-organize-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { toolRowInputClassName } from "../../../../../../components/tools/tool-row-styles";

interface OrganizerSelectionSectionProps {
  isFindingBlankPages: boolean;
  messages: ToolMessages<PdfOrganizeMessageKey>;
  notice: string;
  onSelectAll: () => void;
  onSelectBlankPages: () => void;
  onSelectNone: () => void;
  onSelectParity: (parity: "odd" | "even") => void;
  /** Returns an error message when the ranges cannot be read. */
  onSelectRanges: (input: string) => string | undefined;
}

/** Ways to select pages in bulk: all, none, odd, even, blank, or a typed range. */
export function OrganizerSelectionSection({
  isFindingBlankPages,
  messages,
  notice,
  onSelectAll,
  onSelectBlankPages,
  onSelectNone,
  onSelectParity,
  onSelectRanges,
}: OrganizerSelectionSectionProps) {
  const [rangeInput, setRangeInput] = useState("");
  const [rangeError, setRangeError] = useState("");
  const inputId = useId();

  return (
    <section aria-label={messages.Selection} className="flex flex-col gap-2">
      <div className="flex flex-wrap gap-2">
        <button type="button" className={iosChipButtonClassName} onClick={onSelectAll}>
          {messages["Select All"]}
        </button>
        <button type="button" className={iosChipButtonClassName} onClick={onSelectNone}>
          {messages["Select None"]}
        </button>
        <button
          type="button"
          className={iosChipButtonClassName}
          onClick={function selectOdd() {
            onSelectParity("odd");
          }}
        >
          {messages["Odd Pages"]}
        </button>
        <button
          type="button"
          className={iosChipButtonClassName}
          onClick={function selectEven() {
            onSelectParity("even");
          }}
        >
          {messages["Even Pages"]}
        </button>
        <button
          type="button"
          className={iosChipButtonClassName}
          disabled={isFindingBlankPages}
          onClick={onSelectBlankPages}
        >
          {isFindingBlankPages ? messages["Finding blank pages…"] : messages["Blank Pages"]}
        </button>
      </div>
      <form
        className="flex items-center gap-2"
        onSubmit={function selectRanges(event) {
          event.preventDefault();
          setRangeError(onSelectRanges(rangeInput) ?? "");
        }}
      >
        <label htmlFor={inputId} className="sr-only">
          {messages["Pages to select"]}
        </label>
        <input
          id={inputId}
          value={rangeInput}
          placeholder={`${messages["Pages to select"]}: 1-3, 5, 8-`}
          inputMode="numeric"
          autoComplete="off"
          aria-invalid={rangeError !== "" || undefined}
          className={`${toolRowInputClassName} h-9 rounded-ios-md bg-ios-grouped-cell px-3 text-left`}
          onChange={function updateRange(event) {
            setRangeInput(event.currentTarget.value);
            setRangeError("");
          }}
        />
        <button type="submit" className={iosChipButtonClassName}>
          {messages.Select}
        </button>
      </form>
      {rangeError || notice ? (
        <Text
          role={rangeError ? "alert" : "status"}
          className={
            rangeError
              ? "px-1 text-ios-footnote text-ios-red"
              : "px-1 text-ios-footnote text-ios-secondary-label"
          }
        >
          {rangeError || notice}
        </Text>
      ) : null}
    </section>
  );
}
