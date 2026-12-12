"use client";
import type * as React from "react";

import { PlusIcon } from "@workspace/icons/plus-icon";
import { TrashIcon } from "@workspace/icons/trash-icon";
import { useId } from "react";

import { IosGroupedPane } from "../../../../../../components/ios/ios-grouped-pane";
import { createKeyValueRow, type KeyValueRow } from "./key-value-row";

interface KeyValueRowsLabels {
  readonly add: string;
  readonly enabled: string;
  readonly key: string;
  readonly remove: string;
  readonly value: string;
}

interface KeyValueRowsEditorProps {
  readonly footer?: string;
  readonly heading: string;
  readonly labels: KeyValueRowsLabels;
  readonly onChange: (rows: readonly KeyValueRow[]) => void;
  readonly rows: readonly KeyValueRow[];
}

const fieldClassName =
  "h-9 min-w-0 rounded-ios-sm bg-ios-tertiary-fill px-2.5 font-mono text-ios-subheadline text-ios-label caret-ios-tint outline-none placeholder:text-ios-tertiary-label focus-visible:ring-2 focus-visible:ring-ios-tint/40";

export function KeyValueRowsEditor({
  footer,
  heading,
  labels,
  onChange,
  rows,
}: KeyValueRowsEditorProps): React.JSX.Element {
  const headingId = useId();

  function updateRow(id: string, change: Partial<KeyValueRow>) {
    onChange(
      rows.map(function applyChange(row) {
        return row.id === id ? { ...row, ...change } : row;
      }),
    );
  }

  return (
    <IosGroupedPane heading={heading} headingId={headingId} footer={footer}>
      <ul className="m-0 flex list-none flex-col overflow-hidden rounded-ios-xl bg-ios-grouped-cell p-0">
        {rows.map(function renderRow(row, index) {
          return (
            <li
              key={row.id}
              className="relative flex items-center gap-2 py-2 pr-2 pl-3 not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-3 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator"
            >
              <input
                type="checkbox"
                checked={row.enabled}
                aria-label={`${labels.enabled} ${index + 1}`}
                className="size-4.5 shrink-0 accent-ios-tint"
                onChange={function toggleRow<EventType extends React.ChangeEvent<HTMLInputElement>>(
                  event: Readonly<EventType>,
                ) {
                  updateRow(row.id, { enabled: event.currentTarget.checked });
                }}
              />
              <span className="grid min-w-0 flex-1 grid-cols-2 gap-2">
                <input
                  type="text"
                  value={row.key}
                  placeholder={labels.key}
                  aria-label={`${labels.key} ${index + 1}`}
                  autoComplete="off"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  className={fieldClassName}
                  onChange={function updateKey(event: {
                    readonly currentTarget: { readonly value: string };
                  }) {
                    updateRow(row.id, { key: event.currentTarget.value });
                  }}
                />
                <input
                  type="text"
                  value={row.value}
                  placeholder={labels.value}
                  aria-label={`${labels.value} ${index + 1}`}
                  autoComplete="off"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  className={fieldClassName}
                  onChange={function updateValue(event: {
                    readonly currentTarget: { readonly value: string };
                  }) {
                    updateRow(row.id, { value: event.currentTarget.value });
                  }}
                />
              </span>
              <button
                type="button"
                aria-label={`${labels.remove} ${index + 1}`}
                className="flex size-9 shrink-0 items-center justify-center rounded-full text-ios-red outline-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:opacity-60 [&_svg]:size-4.5"
                onClick={function removeRow() {
                  const remaining = rows.filter(function keepOthers(other) {
                    return other.id !== row.id;
                  });
                  onChange(remaining.length > 0 ? remaining : [createKeyValueRow()]);
                }}
              >
                <TrashIcon />
              </button>
            </li>
          );
        })}
        <li>
          <button
            type="button"
            className="flex min-h-11 w-full items-center gap-2 px-4 text-ios-body text-ios-tint outline-none focus-visible:bg-ios-fill active:bg-ios-grouped-cell-pressed [&_svg]:size-4"
            onClick={function addRow() {
              onChange([...rows, createKeyValueRow()]);
            }}
          >
            <PlusIcon aria-hidden="true" strokeWidth={2.6} />
            {labels.add}
          </button>
        </li>
      </ul>
    </IosGroupedPane>
  );
}
