"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ColorBlindnessMessageKey } from "./color-blindness-simulator-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { formatPercent } from "../generators-shared/format-units";
import { ImageSimulation } from "./image-simulation";
import { PaletteSimulation } from "./palette-simulation";

interface ColorBlindnessSimulatorProps {
  readonly messages: ToolMessages<ColorBlindnessMessageKey>;
}

type SimulationMode = "image" | "palette";

export function ColorBlindnessSimulator({
  messages,
}: ColorBlindnessSimulatorProps): React.JSX.Element {
  const [mode, setMode] = useState<SimulationMode>("image");
  const [severity, setSeverity] = useState(60);

  return (
    <>
      <IosSegmentedControl
        label={messages.Mode}
        value={mode}
        options={[
          { value: "image", label: messages.Image },
          { value: "palette", label: messages.Palette },
        ]}
        onChange={setMode}
      />
      <IosListSection
        className="px-0"
        footer={
          messages[
            "Severity applies to the weak (-maly) types. Simulations use the Machado et al. (2009) model in linear RGB."
          ]
        }
      >
        <ToolSliderRow
          label={messages.Severity}
          min={0}
          max={100}
          step={10}
          value={severity}
          formatValue={formatPercent}
          onChange={setSeverity}
        />
      </IosListSection>
      <div hidden={mode !== "image"} className="flex flex-col gap-6">
        <ImageSimulation messages={messages} severity={severity / 100} />
      </div>
      <div hidden={mode !== "palette"} className="flex flex-col gap-6">
        <PaletteSimulation messages={messages} severity={severity / 100} />
      </div>
    </>
  );
}
