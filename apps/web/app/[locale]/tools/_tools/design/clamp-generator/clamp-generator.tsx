"use client";
import type * as React from "react";

import { PlusIcon } from "@workspace/icons/plus-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ClampGeneratorMessageKey } from "./clamp-generator-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { CodeOutput } from "../shared/code-output";
import { roundTo } from "../shared/color";
import {
  formatFluidClamp,
  getFluidLine,
  getFluidSizeAt,
  type FluidSizeInput,
  type FluidUnit,
} from "../shared/fluid-size";
import { checkFluidAccessibility } from "./fluid-accessibility";

interface ClampGeneratorProps {
  readonly messages: ToolMessages<ClampGeneratorMessageKey>;
}

interface FluidRow {
  readonly id: string;
  readonly maxSize: number;
  readonly minSize: number;
  readonly name: string;
}

function formatPixels(value: number) {
  return `${String(value)}px`;
}

function positiveOr(value: number, fallback: number) {
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

function finiteOr(value: number, fallback: number) {
  return Number.isFinite(value) ? value : fallback;
}

function toTokenName(name: string, index: number) {
  return (
    name
      .trim()
      .toLowerCase()
      .replaceAll(/[^a-z\d]+/gu, "-")
      .replaceAll(/^-+|-+$/gu, "") || `size-${String(index + 1)}`
  );
}

export function ClampGenerator({ messages }: ClampGeneratorProps): React.JSX.Element {
  const [unit, setUnit] = useState<FluidUnit>("rem");
  const [rootSize, setRootSize] = useState(16);
  const [minViewport, setMinViewport] = useState(360);
  const [maxViewport, setMaxViewport] = useState(1280);
  const [viewport, setViewport] = useState(768);
  const [rows, setRows] = useState<readonly FluidRow[]>([
    { id: "body", name: messages.Body, minSize: 16, maxSize: 18 },
    { id: "heading", name: messages.Heading, minSize: 28, maxSize: 48 },
    { id: "spacing", name: messages.Spacing, minSize: 16, maxSize: 32 },
  ]);
  const root = positiveOr(rootSize, 16);
  const lowViewport = positiveOr(minViewport, 360);
  const highViewport = Math.max(lowViewport + 1, positiveOr(maxViewport, 1280));
  const sliderMin = Math.max(200, Math.min(320, lowViewport - 100));
  const sliderMax = Math.max(1920, highViewport + 200);

  function toInput(row: FluidRow): FluidSizeInput {
    return {
      minSize: Math.max(0, finiteOr(row.minSize, 0)),
      maxSize: Math.max(0, finiteOr(row.maxSize, 0)),
      minViewport: lowViewport,
      maxViewport: highViewport,
      rootSize: root,
      unit,
    };
  }

  function updateRow(id: string, changes: Partial<FluidRow>) {
    setRows(
      rows.map(function changeRow(row) {
        return row.id === id ? { ...row, ...changes } : row;
      }),
    );
  }

  const css = `:root {\n${rows
    .map(function formatRow(row, index) {
      return `  --${toTokenName(row.name, index)}: ${formatFluidClamp(toInput(row))};`;
    })
    .join("\n")}\n}`;

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="flex flex-col gap-6">
        <IosSegmentedControl
          label={messages.Unit}
          value={unit}
          options={[
            { value: "rem", label: "rem" },
            { value: "px", label: "px" },
          ]}
          onChange={setUnit}
        />
        <IosListSection className="px-0">
          <ToolNumberRow
            label={messages["Minimum viewport"]}
            unit="px"
            min={1}
            value={minViewport}
            onChange={setMinViewport}
          />
          <ToolNumberRow
            label={messages["Maximum viewport"]}
            unit="px"
            min={1}
            value={maxViewport}
            onChange={setMaxViewport}
          />
          {unit === "rem" ? (
            <ToolNumberRow
              label={messages["Root font size"]}
              unit="px"
              min={1}
              value={rootSize}
              onChange={setRootSize}
            />
          ) : null}
        </IosListSection>
        {rows.map(function renderRow(row, index) {
          const input = toInput(row);
          const { slope, intercept } = getFluidLine(input);
          const accessibility = checkFluidAccessibility(input);
          const interceptText =
            unit === "rem"
              ? `${String(roundTo(intercept, 3))}px = ${String(roundTo(intercept / root, 4))}rem`
              : `${String(roundTo(intercept, 3))}px`;
          return (
            <IosListSection
              key={row.id}
              className="px-0"
              header={row.name || formatMessage(messages["Size {index}"], { index: index + 1 })}
              footer={
                <button
                  type="button"
                  disabled={rows.length <= 1}
                  className={cn(iosChipButtonClassName, "mt-1 text-ios-red")}
                  onClick={function removeRow() {
                    setRows(
                      rows.filter(function isKept(candidate) {
                        return candidate.id !== row.id;
                      }),
                    );
                  }}
                >
                  {messages.Remove}
                </button>
              }
            >
              <ToolTextInputRow
                label={messages.Name}
                value={row.name}
                onChange={function changeName(name) {
                  updateRow(row.id, { name });
                }}
              />
              <ToolNumberRow
                label={messages["Minimum size"]}
                unit="px"
                min={0}
                value={row.minSize}
                onChange={function changeMinimum(minSize) {
                  updateRow(row.id, { minSize });
                }}
              />
              <ToolNumberRow
                label={messages["Maximum size"]}
                unit="px"
                min={0}
                value={row.maxSize}
                onChange={function changeMaximum(maxSize) {
                  updateRow(row.id, { maxSize });
                }}
              />
              <ToolCopyValueRow
                label="clamp()"
                value={formatFluidClamp(input)}
                monospace
                copyLabel={messages.Copy}
                copiedLabel={messages.Copied}
              />
              <IosValueRow
                label={messages.Slope}
                monospaceValue
                value={`(${String(input.maxSize)} − ${String(input.minSize)}) ÷ (${String(highViewport)} − ${String(lowViewport)}) = ${String(roundTo(slope, 5))} → ${String(roundTo(slope * 100, 4))}vw`}
              />
              <IosValueRow
                label={messages.Intercept}
                monospaceValue
                value={`${String(input.minSize)} − ${String(roundTo(slope, 5))} × ${String(lowViewport)} = ${interceptText}`}
              />
              <IosValueRow
                label={messages["Follows the reader's font size (rem)"]}
                value={accessibility.followsFontSettings ? messages.Pass : messages.Fail}
                status={accessibility.followsFontSettings ? "positive" : "negative"}
              />
              <IosValueRow
                label={messages["Zooms to 200% (largest ≤ 2.5 × smallest)"]}
                value={`${String(roundTo(accessibility.ratio, 2))}× · ${accessibility.zoomsTo200Percent ? messages.Pass : messages.Fail}`}
                status={accessibility.zoomsTo200Percent ? "positive" : "negative"}
              />
            </IosListSection>
          );
        })}
        <button
          type="button"
          className={cn(iosChipButtonClassName, "gap-1 self-start [&_svg]:size-4")}
          onClick={function addRow() {
            const last = rows.at(-1);
            setRows([
              ...rows,
              {
                id: crypto.randomUUID(),
                name: formatMessage(messages["Size {index}"], { index: rows.length + 1 }),
                minSize: Math.round((last?.maxSize ?? 16) * 1.1),
                maxSize: Math.round((last?.maxSize ?? 16) * 1.6),
              },
            ]);
          }}
        >
          <PlusIcon aria-hidden="true" />
          {messages.Add}
        </button>
        <Text className="px-5 text-ios-footnote text-ios-secondary-label">
          {
            messages[
              "Text must still reach 200% when zoomed (WCAG 1.4.4). Zoom scales rem and px but not vw, so keep the range within 2.5×."
            ]
          }
        </Text>
      </div>
      <div className="flex flex-col gap-6">
        <IosListSection className="px-0" header={messages.Preview}>
          <ToolSliderRow
            label={messages["Viewport width"]}
            min={sliderMin}
            max={sliderMax}
            value={Math.min(sliderMax, Math.max(sliderMin, viewport))}
            formatValue={formatPixels}
            onChange={setViewport}
          />
        </IosListSection>
        <section
          aria-label={messages.Sizes}
          aria-live="polite"
          className="flex flex-col gap-4 overflow-hidden rounded-ios-xl bg-ios-grouped-cell p-4"
        >
          {rows.map(function renderPreview(row, index) {
            const size = getFluidSizeAt(toInput(row), viewport);
            return (
              <div key={row.id} className="flex min-w-0 flex-col gap-1">
                <Text as="span" className="text-ios-caption1 text-ios-secondary-label tabular-nums">
                  {`${row.name || formatMessage(messages["Size {index}"], { index: index + 1 })} · ${String(roundTo(size, 2))}px`}
                </Text>
                <p className="truncate leading-tight text-ios-label" style={{ fontSize: size }}>
                  {messages["The quick brown fox jumps over the lazy dog"]}
                </p>
                <span
                  className="h-2 rounded-full bg-ios-tint"
                  style={{ width: Math.min(size * 4, 600), maxWidth: "100%" }}
                />
              </div>
            );
          })}
        </section>
        <CodeOutput
          heading={messages["CSS variables"]}
          formatLabel={messages.Format}
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
          options={[{ id: "css", label: "CSS", value: css }]}
        />
      </div>
    </div>
  );
}
