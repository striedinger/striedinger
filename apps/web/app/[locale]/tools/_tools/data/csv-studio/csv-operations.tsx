"use client";
import type * as React from "react";

import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { CsvStudioMessageKey } from "./csv-studio-messages";
import type { ColumnTarget, StudioColumn, TableOperation, TextCase } from "./table-operations";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { hasText } from "../../../../../../lib/values";
import { createFindPattern } from "./table-operations";

interface CsvOperationsProps {
  readonly canUndo: boolean;
  readonly columns: readonly StudioColumn[];
  readonly isApplying: boolean;
  readonly messages: ToolMessages<CsvStudioMessageKey>;
  readonly onApply: (operation: TableOperation) => void;
  readonly onUndo: () => void;
  readonly status: string | undefined;
}

const operationKinds = [
  "trim",
  "collapseSpaces",
  "changeCase",
  "removeEmptyRows",
  "removeEmptyColumns",
  "removeDuplicates",
  "findReplace",
  "fillEmpty",
  "renameColumn",
  "deleteColumn",
  "moveLeft",
  "moveRight",
  "splitColumn",
  "mergeColumns",
] as const;

type OperationKind = (typeof operationKinds)[number];

const operationLabelKeys = {
  trim: "Trim spaces",
  collapseSpaces: "Collapse repeated spaces",
  changeCase: "Change case",
  removeEmptyRows: "Remove empty rows",
  removeEmptyColumns: "Remove empty columns",
  removeDuplicates: "Remove duplicate rows",
  findReplace: "Find and replace",
  fillEmpty: "Fill empty cells",
  renameColumn: "Rename column",
  deleteColumn: "Delete column",
  moveLeft: "Move column left",
  moveRight: "Move column right",
  splitColumn: "Split column",
  mergeColumns: "Merge columns",
} as const satisfies Record<OperationKind, CsvStudioMessageKey>;

const targetedKinds = new Set<OperationKind>([
  "trim",
  "collapseSpaces",
  "changeCase",
  "findReplace",
  "fillEmpty",
]);

const singleColumnKinds = new Set<OperationKind>([
  "renameColumn",
  "deleteColumn",
  "moveLeft",
  "moveRight",
  "splitColumn",
]);

const maximumColumnSwitches = 60;

function toggleId(ids: readonly number[], id: number, isOn: boolean) {
  return isOn
    ? [...ids, id]
    : ids.filter(function isOther(other) {
        return other !== id;
      });
}

export function CsvOperations({
  canUndo,
  columns,
  isApplying,
  messages,
  onApply,
  onUndo,
  status,
}: CsvOperationsProps): React.JSX.Element {
  const [kind, setKind] = useState<OperationKind>("trim");
  const [target, setTarget] = useState("all");
  const [chosenColumn, setChosenColumn] = useState("");
  const [textCase, setTextCase] = useState<TextCase>("title");
  const [newName, setNewName] = useState("");
  const [splitDelimiter, setSplitDelimiter] = useState(",");
  const [parts, setParts] = useState(2);
  const [mergeIds, setMergeIds] = useState<readonly number[]>([]);
  const [separator, setSeparator] = useState(" ");
  const [mergedName, setMergedName] = useState("");
  const [keyIds, setKeyIds] = useState<readonly number[]>([]);
  const [find, setFind] = useState("");
  const [replacement, setReplacement] = useState("");
  const [matchCase, setMatchCase] = useState(false);
  const [useRegex, setUseRegex] = useState(false);
  const [fillValue, setFillValue] = useState("");

  const columnIds = new Set(
    columns.map(function readId(column) {
      return column.id;
    }),
  );
  const [firstColumn] = columns;
  const columnId = columnIds.has(Number(chosenColumn)) ? Number(chosenColumn) : firstColumn?.id;
  const columnTarget: ColumnTarget =
    target !== "all" && columnIds.has(Number(target)) ? Number(target) : "all";
  const presentMergeIds = mergeIds.filter(function isPresent(id) {
    return columnIds.has(id);
  });
  const presentKeyIds = keyIds.filter(function isPresent(id) {
    return columnIds.has(id);
  });
  const columnOptions = columns.map(function createOption(column) {
    return { value: String(column.id), label: column.name };
  });
  const isInvalidPattern =
    kind === "findReplace" && useRegex && find !== "" && !createFindPattern(find, matchCase, true);
  const needsMoreColumns = kind === "mergeColumns" && presentMergeIds.length < 2;
  const problem = isInvalidPattern
    ? messages["This regular expression is not valid."]
    : needsMoreColumns
      ? messages["Choose at least two columns."]
      : undefined;

  function buildOperation(): TableOperation | undefined {
    switch (kind) {
      case "trim":
        return { type: "trim", target: columnTarget };
      case "collapseSpaces":
        return { type: "collapseSpaces", target: columnTarget };
      case "changeCase":
        return { type: "changeCase", target: columnTarget, textCase };
      case "fillEmpty":
        return { type: "fillEmpty", target: columnTarget, value: fillValue };
      case "findReplace":
        return {
          type: "findReplace",
          target: columnTarget,
          find,
          replace: replacement,
          matchCase,
          useRegex,
        };
      case "removeEmptyRows":
        return { type: "removeEmptyRows" };
      case "removeEmptyColumns":
        return { type: "removeEmptyColumns" };
      case "removeDuplicates":
        return { type: "removeDuplicates", keyColumnIds: presentKeyIds };
      case "mergeColumns":
        return { type: "mergeColumns", columnIds: presentMergeIds, separator, name: mergedName };
      case "renameColumn":
      case "deleteColumn":
      case "moveLeft":
      case "moveRight":
      case "splitColumn":
        return buildColumnOperation(kind);
      default:
        throw new RangeError("Unexpected kind");
    }
  }

  function buildColumnOperation(
    columnKind: "deleteColumn" | "moveLeft" | "moveRight" | "renameColumn" | "splitColumn",
  ): TableOperation | undefined {
    if (columnId === undefined) return undefined;
    if (columnKind === "renameColumn") {
      return newName.trim() ? { type: "renameColumn", columnId, name: newName.trim() } : undefined;
    }
    if (columnKind === "deleteColumn") return { type: "deleteColumn", columnId };
    if (columnKind === "splitColumn") {
      return { type: "splitColumn", columnId, delimiter: splitDelimiter, parts };
    }
    return { type: "moveColumn", columnId, offset: columnKind === "moveLeft" ? -1 : 1 };
  }

  const operation = hasText(problem) ? undefined : buildOperation();

  function renderColumnSwitches(
    ids: readonly number[],
    onChange: (ids: readonly number[]) => void,
  ) {
    return columns.slice(0, maximumColumnSwitches).map(function renderSwitch(column) {
      return (
        <IosSwitchRow
          key={column.id}
          label={column.name}
          checked={ids.includes(column.id)}
          onCheckedChange={function toggleColumn(isOn) {
            onChange(toggleId(ids, column.id, isOn));
          }}
        />
      );
    });
  }

  return (
    <div className="flex flex-col gap-2">
      <IosListSection
        className="px-0"
        header={messages["Clean Up"]}
        footer={
          hasText(problem) ? (
            <span className="text-ios-red">{problem}</span>
          ) : kind === "removeDuplicates" ? (
            messages["Turn none on to compare whole rows."]
          ) : undefined
        }
      >
        <ToolSelectRow
          label={messages.Operation}
          value={kind}
          options={operationKinds.map(function createOption(value) {
            return { value, label: messages[operationLabelKeys[value]] };
          })}
          onChange={setKind}
        />
        {targetedKinds.has(kind) ? (
          <ToolSelectRow
            label={messages.Column}
            value={columnTarget === "all" ? "all" : String(columnTarget)}
            options={[{ value: "all", label: messages["All columns"] }, ...columnOptions]}
            onChange={setTarget}
          />
        ) : null}
        {singleColumnKinds.has(kind) && columnId !== undefined ? (
          <ToolSelectRow
            label={messages.Column}
            value={String(columnId)}
            options={columnOptions}
            onChange={setChosenColumn}
          />
        ) : null}
        {kind === "changeCase" ? (
          <ToolSelectRow
            label={messages.Case}
            value={textCase}
            options={[
              { value: "upper", label: messages.UPPERCASE },
              { value: "lower", label: messages.lowercase },
              { value: "title", label: messages["Title Case"] },
            ]}
            onChange={setTextCase}
          />
        ) : null}
        {kind === "fillEmpty" ? (
          <ToolTextInputRow
            label={messages["Fill with"]}
            value={fillValue}
            onChange={setFillValue}
          />
        ) : null}
        {kind === "findReplace" ? (
          <>
            <ToolTextInputRow label={messages.Find} value={find} monospace onChange={setFind} />
            <ToolTextInputRow
              label={messages["Replace with"]}
              value={replacement}
              monospace
              onChange={setReplacement}
            />
            <IosSwitchRow
              label={messages["Match case"]}
              checked={matchCase}
              onCheckedChange={setMatchCase}
            />
            <IosSwitchRow
              label={messages["Regular expression"]}
              checked={useRegex}
              onCheckedChange={setUseRegex}
            />
          </>
        ) : null}
        {kind === "renameColumn" ? (
          <ToolTextInputRow label={messages["New name"]} value={newName} onChange={setNewName} />
        ) : null}
        {kind === "splitColumn" ? (
          <>
            <ToolTextInputRow
              label={messages["Split on"]}
              value={splitDelimiter}
              monospace
              onChange={setSplitDelimiter}
            />
            <ToolNumberRow
              label={messages["Number of parts"]}
              value={parts}
              min={2}
              max={50}
              step={1}
              onChange={setParts}
            />
          </>
        ) : null}
        {kind === "mergeColumns" ? (
          <>
            <ToolTextInputRow
              label={messages.Separator}
              value={separator}
              monospace
              onChange={setSeparator}
            />
            <ToolTextInputRow
              label={messages["Merged column name"]}
              value={mergedName}
              onChange={setMergedName}
            />
          </>
        ) : null}
      </IosListSection>
      {kind === "mergeColumns" ? (
        <IosListSection className="px-0" header={messages["Columns to merge"]}>
          {renderColumnSwitches(presentMergeIds, setMergeIds)}
        </IosListSection>
      ) : null}
      {kind === "removeDuplicates" ? (
        <IosListSection className="px-0" header={messages["Compare only these columns"]}>
          {renderColumnSwitches(presentKeyIds, setKeyIds)}
        </IosListSection>
      ) : null}
      <div className="flex flex-wrap items-center gap-2 px-5">
        <button
          type="button"
          disabled={!operation || isApplying}
          className={iosChipButtonClassName}
          onClick={function applyOperation() {
            if (operation) onApply(operation);
          }}
        >
          {messages.Apply}
        </button>
        <button
          type="button"
          disabled={!canUndo}
          className={iosChipButtonClassName}
          onClick={onUndo}
        >
          {messages.Undo}
        </button>
        <span
          aria-live="polite"
          className={cn(
            "text-ios-footnote text-ios-secondary-label",
            !hasText(status) && "sr-only",
          )}
        >
          {status}
        </span>
      </div>
    </div>
  );
}
