"use client";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { CssUnitsMessageKey } from "./css-units-messages";
import type { TableExportLabels } from "./table-export";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolTextPane } from "../../../../../../components/tools/tool-text-pane";
import { roundTo } from "../shared/color";
import { parseNumberList, snapToGrid, type SnapMode } from "./css-units";
import { TableExport } from "./table-export";

interface GridSnapperProps {
  messages: ToolMessages<CssUnitsMessageKey>;
  tableLabels: TableExportLabels;
}

const maxValues = 500;

/** Snaps a list of values to a 4 or 8 point grid, or any other grid size. */
export function GridSnapper({ messages, tableLabels }: GridSnapperProps) {
  const [grid, setGrid] = useState(8);
  const [mode, setMode] = useState<SnapMode>("round");
  const [text, setText] = useState("5, 13, 22, 30, 47, 61, 90");
  const values = parseNumberList(text).slice(0, maxValues);
  const gridSize = Number.isFinite(grid) && grid > 0 ? grid : 8;

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="flex flex-col gap-6">
        <IosSegmentedControl
          label={messages["Grid size"]}
          value={String(gridSize)}
          options={[
            { value: "4", label: "4pt" },
            { value: "8", label: "8pt" },
            { value: "10", label: "10pt" },
            { value: "12", label: "12pt" },
          ]}
          onChange={function chooseGrid(next) {
            setGrid(Number(next));
          }}
        />
        <IosListSection className="px-0">
          <ToolNumberRow
            label={messages["Grid size"]}
            unit="px"
            min={1}
            value={grid}
            onChange={setGrid}
          />
        </IosListSection>
        <IosSegmentedControl
          label={messages.Rounding}
          value={mode}
          options={[
            { value: "round", label: messages.Nearest },
            { value: "floor", label: messages.Down },
            { value: "ceil", label: messages.Up },
          ]}
          onChange={setMode}
        />
        <ToolTextPane
          heading={messages.Values}
          value={text}
          size="sm"
          monospace
          onChange={setText}
          footer={messages["Type values separated by commas, spaces, or lines."]}
        />
      </div>
      <TableExport
        caption={messages.Snapped}
        fileName="grid-snapped"
        header={[messages.Value, messages.Snapped, messages.Difference]}
        labels={tableLabels}
        rows={values.map(function createRow(value) {
          const snapped = snapToGrid(value, gridSize, mode);
          const difference = roundTo(snapped - value, 4);
          return [
            `${String(value)}px`,
            `${String(snapped)}px`,
            `${difference > 0 ? "+" : ""}${String(difference)}`,
          ];
        })}
      />
    </div>
  );
}
