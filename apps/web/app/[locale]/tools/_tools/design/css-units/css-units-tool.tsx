"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { CssUnitsMessageKey } from "./css-units-messages";
import type { TableExportLabels } from "./table-export";

import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { GridSnapper } from "./grid-snapper";
import { RemConverter } from "./rem-converter";
import { SpacingScale } from "./spacing-scale";
import { ViewportConverter } from "./viewport-converter";

interface CssUnitsToolProps {
  readonly messages: ToolMessages<CssUnitsMessageKey>;
}

type UnitsMode = "rem" | "viewport" | "grid" | "spacing";

export function CssUnitsTool({ messages }: CssUnitsToolProps): React.JSX.Element {
  const [mode, setMode] = useState<UnitsMode>("rem");
  const tableLabels: TableExportLabels = {
    copied: messages.Copied,
    copyCsv: messages["Copy CSV"],
    copyMarkdown: messages["Copy Markdown"],
    downloadCsv: messages["Download CSV"],
  };

  return (
    <>
      <IosSegmentedControl
        label={messages.Mode}
        value={mode}
        options={[
          { value: "rem", label: "px ↔ rem" },
          { value: "viewport", label: messages.Viewport },
          { value: "grid", label: messages.Grid },
          { value: "spacing", label: messages.Spacing },
        ]}
        onChange={setMode}
      />
      {mode === "rem" ? <RemConverter messages={messages} tableLabels={tableLabels} /> : null}
      {mode === "viewport" ? <ViewportConverter messages={messages} /> : null}
      {mode === "grid" ? <GridSnapper messages={messages} tableLabels={tableLabels} /> : null}
      {mode === "spacing" ? <SpacingScale messages={messages} tableLabels={tableLabels} /> : null}
    </>
  );
}
