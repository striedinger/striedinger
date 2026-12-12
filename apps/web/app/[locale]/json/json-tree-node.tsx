"use client";
import type * as React from "react";

import { ChevronRightIcon } from "@workspace/icons/chevron-right-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { JsonValue } from "./types";

import { isJsonArray } from "./types";

interface JsonTreeNodeProps {
  readonly collapseLabel: string;
  readonly defaultExpanded: boolean;
  readonly expandLabel: string;
  readonly name?: string | undefined;
  readonly value: JsonValue;
}

export function JsonTreeNode({
  collapseLabel,
  defaultExpanded,
  expandLabel,
  name,
  value,
}: Readonly<JsonTreeNodeProps>): React.JSX.Element {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const isArray = isJsonArray(value);
  const isObject = typeof value === "object" && value !== null && !isArray;
  const isContainer = isArray || isObject;

  if (!isContainer) {
    return (
      <div className="flex min-w-0 items-start gap-2 pl-7">
        {name === undefined ? null : (
          <Text as="span" family="mono" className={cn(codeClassName, "shrink-0", keyClassName)}>
            {JSON.stringify(name)}:
          </Text>
        )}
        <Text
          as="span"
          family="mono"
          className={cn(codeClassName, "break-all", getPrimitiveClassName(value))}
        >
          {JSON.stringify(value)}
        </Text>
      </div>
    );
  }

  const entries = isArray
    ? value.map(function mapArrayValue(item, index) {
        return [String(index), item] as const;
      })
    : Object.entries(value);
  const openingToken = isArray ? "[" : "{";
  const closingToken = isArray ? "]" : "}";

  function handleExpandedChange() {
    setExpanded(function toggleExpanded(currentExpanded) {
      return !currentExpanded;
    });
  }

  return (
    <div className="flex flex-col [contain-intrinsic-size:auto_24px] [content-visibility:auto]">
      <div className="flex items-center gap-1">
        <button
          type="button"
          className="flex size-6 shrink-0 items-center justify-center rounded-full text-ios-tertiary-label outline-none select-none focus-visible:ring-2 focus-visible:ring-ios-tint/50 active:bg-ios-fill"
          aria-label={expanded ? collapseLabel : expandLabel}
          aria-expanded={expanded}
          onClick={handleExpandedChange}
        >
          <ChevronRightIcon
            className={cn(
              "size-3.5 transition-transform duration-200 motion-reduce:transition-none",
              expanded && "rotate-90",
            )}
            strokeWidth={3}
          />
        </button>
        {name === undefined ? null : (
          <Text as="span" family="mono" className={cn(codeClassName, keyClassName)}>
            {JSON.stringify(name)}:
          </Text>
        )}
        <Text as="span" family="mono" className={cn(codeClassName, "text-ios-label")}>
          {openingToken}
          {expanded || entries.length === 0 ? "" : ` … ${closingToken}`}
        </Text>
      </div>

      {expanded ? (
        <div className="ml-3 flex flex-col border-l border-ios-separator pl-2">
          {entries.map(function renderEntry([entryName, entryValue]) {
            return (
              <JsonTreeNode
                key={entryName}
                name={isArray ? undefined : entryName}
                value={entryValue}
                defaultExpanded={defaultExpanded}
                expandLabel={expandLabel}
                collapseLabel={collapseLabel}
              />
            );
          })}
          <Text as="span" family="mono" className={cn(codeClassName, "text-ios-label")}>
            {closingToken}
          </Text>
        </div>
      ) : null}
    </div>
  );
}

const codeClassName = "text-ios-footnote leading-6";
const keyClassName = "text-ios-secondary-label";

function getPrimitiveClassName(value: Readonly<JsonValue>): string {
  if (value === null) {
    return "text-ios-tertiary-label";
  }

  if (typeof value === "string") return "text-ios-green";
  if (typeof value === "number") return "text-ios-tint";
  if (typeof value === "boolean") return "text-ios-orange";
  return "text-ios-label";
}
