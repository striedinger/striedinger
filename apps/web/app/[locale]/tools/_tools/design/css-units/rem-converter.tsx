"use client";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { CssUnitsMessageKey } from "./css-units-messages";
import type { TableExportLabels } from "./table-export";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { roundTo } from "../shared/color";
import {
  commonPixelSizes,
  fontRelativeUnits,
  fontUnitToPixels,
  pixelsToFontUnit,
  type FontRelativeUnit,
} from "./css-units";
import { TableExport } from "./table-export";

interface RemConverterProps {
  messages: ToolMessages<CssUnitsMessageKey>;
  tableLabels: TableExportLabels;
}

function positiveOr(value: number, fallback: number) {
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

/** px, rem, em, %, and pt from any one of them, plus a table of common sizes. */
export function RemConverter({ messages, tableLabels }: RemConverterProps) {
  const [value, setValue] = useState(24);
  const [unit, setUnit] = useState<FontRelativeUnit>("px");
  const [rootSize, setRootSize] = useState(16);
  const [parentSize, setParentSize] = useState(16);
  const context = { rootSize: positiveOr(rootSize, 16), parentSize: positiveOr(parentSize, 16) };
  const pixels = Number.isFinite(value) ? fontUnitToPixels(value, unit, context) : Number.NaN;

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="flex flex-col gap-6">
        <IosListSection
          className="px-0"
          footer={messages["em and % are relative to the parent font size; rem to the root."]}
        >
          <ToolNumberRow label={messages.Value} value={value} onChange={setValue} />
          <ToolSelectRow
            label={messages.Unit}
            value={unit}
            options={fontRelativeUnits.map(function createOption(entry) {
              return { value: entry, label: entry };
            })}
            onChange={setUnit}
          />
          <ToolNumberRow
            label={messages["Root font size"]}
            unit="px"
            min={1}
            value={rootSize}
            onChange={setRootSize}
          />
          <ToolNumberRow
            label={messages["Parent font size"]}
            unit="px"
            min={1}
            value={parentSize}
            onChange={setParentSize}
          />
        </IosListSection>
        <IosListSection className="px-0" header={messages["Converted values"]}>
          {fontRelativeUnits.map(function renderUnit(target) {
            const converted = Number.isFinite(pixels)
              ? `${String(roundTo(pixelsToFontUnit(pixels, target, context), 4))}${target}`
              : "";
            return (
              <ToolCopyValueRow
                key={target}
                label={target}
                value={converted}
                monospace
                copyLabel={messages.Copy}
                copiedLabel={messages.Copied}
              />
            );
          })}
        </IosListSection>
      </div>
      <section className="flex flex-col gap-2" aria-label={messages["Common sizes"]}>
        <TableExport
          caption={messages["Common sizes"]}
          fileName="px-to-rem"
          header={["px", "rem", "em", "pt"]}
          labels={tableLabels}
          rows={commonPixelSizes.map(function createRow(size) {
            return [
              `${String(size)}px`,
              `${String(roundTo(size / context.rootSize, 4))}rem`,
              `${String(roundTo(size / context.parentSize, 4))}em`,
              `${String(roundTo(size * 0.75, 2))}pt`,
            ];
          })}
        />
      </section>
    </div>
  );
}
