"use client";
import type * as React from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { CleaningOperationId, CleaningOptions } from "./clean-text";
import type { TextCleanerMessageKey } from "./text-cleaner-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { LabelledSegmentedControl } from "../shared/labelled-segmented-control";

interface CleaningStepOptionsProps {
  readonly messages: ToolMessages<TextCleanerMessageKey>;
  readonly onChange: (options: CleaningOptions) => void;
  readonly onReshuffle: () => void;
  readonly operation: CleaningOperationId;
  readonly options: CleaningOptions;
}

export function CleaningStepOptions({
  messages,
  onChange,
  onReshuffle,
  operation,
  options,
}: CleaningStepOptionsProps): React.JSX.Element | null {
  function update(changes: Partial<CleaningOptions>) {
    onChange({ ...options, ...changes });
  }

  switch (operation) {
    case "dedupe":
      return (
        <LabelledSegmentedControl
          label={messages.Duplicates}
          value={options.dedupeIgnoreCase ? "ignore" : "match"}
          options={[
            { label: messages["Match case"], value: "match" },
            { label: messages["Ignore case"], value: "ignore" },
          ]}
          onChange={function setIgnoreCase(value) {
            update({ dedupeIgnoreCase: value === "ignore" });
          }}
        />
      );
    case "sort":
      return (
        <>
          <LabelledSegmentedControl
            label={messages["Sort by"]}
            value={options.sortMethod}
            options={[
              { label: messages.Alphabetical, value: "alphabetical" },
              { label: messages.Natural, value: "natural" },
              { label: messages.Length, value: "length" },
            ]}
            onChange={function setSortMethod(sortMethod) {
              update({ sortMethod });
            }}
          />
          <LabelledSegmentedControl
            label={messages.Order}
            value={options.sortDirection}
            options={[
              { label: messages.Ascending, value: "ascending" },
              { label: messages.Descending, value: "descending" },
            ]}
            onChange={function setSortDirection(sortDirection) {
              update({ sortDirection });
            }}
          />
        </>
      );
    case "quotes":
      return (
        <LabelledSegmentedControl
          label={messages.Style}
          value={options.quoteStyle}
          options={[
            { label: messages.Straight, value: "straight" },
            { label: messages.Typographic, value: "typographic" },
          ]}
          onChange={function setQuoteStyle(quoteStyle) {
            update({ quoteStyle });
          }}
        />
      );
    case "shuffle":
      return (
        <button
          type="button"
          className={`${iosChipButtonClassName} self-start`}
          onClick={onReshuffle}
        >
          {messages.Reshuffle}
        </button>
      );
    case "joinLines":
      return (
        <LabelledSegmentedControl
          label={messages.Separator}
          value={options.joinSeparator}
          options={[
            { label: messages.Space, value: "space" },
            { label: messages.Comma, value: "comma" },
            { label: messages.None, value: "none" },
          ]}
          onChange={function setJoinSeparator(joinSeparator) {
            update({ joinSeparator });
          }}
        />
      );
    case "lineNumbers":
      return (
        <>
          <LabelledSegmentedControl
            label={messages.Action}
            value={options.lineNumberAction}
            options={[
              { label: messages.Add, value: "add" },
              { label: messages.Remove, value: "remove" },
            ]}
            onChange={function setLineNumberAction(lineNumberAction) {
              update({ lineNumberAction });
            }}
          />
          {options.lineNumberAction === "add" ? (
            <LabelledSegmentedControl
              label={messages.Style}
              value={options.lineNumberFormat}
              options={[
                { label: "1.", value: "dot" },
                { label: messages.Tab, value: "tab" },
                { label: "01", value: "padded" },
              ]}
              onChange={function setLineNumberFormat(lineNumberFormat) {
                update({ lineNumberFormat });
              }}
            />
          ) : null}
        </>
      );
    case "removeInvisible":
    case "stripHtml":
    case "trim":
    case "collapseSpaces":
    case "removeEmpty":
    case "reverse":
      return null;
    default:
      throw new RangeError("Unexpected operation");
  }
}
