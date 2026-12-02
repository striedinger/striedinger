"use client";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { CssUnitsMessageKey } from "./css-units-messages";
import type { TableExportLabels } from "./table-export";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { CodeOutput } from "../shared/code-output";
import {
  createSpacingScale,
  formatLength,
  formatSpacingCss,
  formatSpacingTailwindConfig,
  formatSpacingTailwindTheme,
  parseNumberList,
  tailwindSpacingMultipliers,
  type SpacingNaming,
} from "./css-units";
import { TableExport } from "./table-export";

interface SpacingScaleProps {
  messages: ToolMessages<CssUnitsMessageKey>;
  tableLabels: TableExportLabels;
}

/** Spacing tokens from a base unit and multipliers, as CSS variables or Tailwind config. */
export function SpacingScale({ messages, tableLabels }: SpacingScaleProps) {
  const [base, setBase] = useState(4);
  const [multipliers, setMultipliers] = useState(tailwindSpacingMultipliers.join(", "));
  const [naming, setNaming] = useState<SpacingNaming>("numeric");
  const [unit, setUnit] = useState<"rem" | "px">("rem");
  const [rootSize, setRootSize] = useState(16);
  const baseUnit = Number.isFinite(base) && base > 0 ? base : 4;
  const root = Number.isFinite(rootSize) && rootSize > 0 ? rootSize : 16;
  const tokens = createSpacingScale(
    baseUnit,
    parseNumberList(multipliers)
      .filter(function isUsable(value) {
        return value >= 0;
      })
      .slice(0, 60),
    naming,
  );

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="flex flex-col gap-6">
        <IosListSection className="px-0">
          <ToolNumberRow
            label={messages["Base unit"]}
            unit="px"
            min={0.5}
            value={base}
            onChange={setBase}
          />
          <ToolTextInputRow
            label={messages.Multipliers}
            value={multipliers}
            monospace
            onChange={setMultipliers}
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
        <IosSegmentedControl
          label={messages.Naming}
          value={naming}
          options={[
            { value: "numeric", label: messages.Numbers },
            { value: "t-shirt", label: messages["T-shirt sizes"] },
          ]}
          onChange={setNaming}
        />
        <IosSegmentedControl
          label={messages.Unit}
          value={unit}
          options={[
            { value: "rem", label: "rem" },
            { value: "px", label: "px" },
          ]}
          onChange={setUnit}
        />
        <CodeOutput
          heading={messages.Tokens}
          formatLabel={messages.Format}
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
          size="md"
          options={[
            {
              id: "css",
              label: messages["CSS variables"],
              value: formatSpacingCss(tokens, unit, root),
            },
            {
              id: "tailwind-theme",
              label: "Tailwind v4",
              value: formatSpacingTailwindTheme(tokens, unit, root),
            },
            {
              id: "tailwind-config",
              label: messages["Tailwind config"],
              value: formatSpacingTailwindConfig(tokens, unit, root),
            },
          ]}
        />
      </div>
      <TableExport
        caption={messages.Tokens}
        fileName="spacing-scale"
        header={[messages.Name, "px", unit === "rem" ? "rem" : "px"]}
        labels={tableLabels}
        rows={tokens.map(function createRow(token) {
          return [token.name, `${String(token.pixels)}px`, formatLength(token.pixels, unit, root)];
        })}
      />
    </div>
  );
}
