"use client";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { NoiseDesign } from "./background-design";
import type { BackgroundGeneratorMessageKey } from "./background-generator-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolColorRow } from "../../../../../../components/tools/tool-color-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { formatPercent } from "../generators-shared/format-units";

interface NoiseEditorProps {
  messages: ToolMessages<BackgroundGeneratorMessageKey>;
  noise: NoiseDesign;
  onChange: (noise: NoiseDesign) => void;
}

/** Grain or turbulence noise: color, opacity, frequency, and a new random seed. */
export function NoiseEditor({ messages, noise, onChange }: NoiseEditorProps) {
  return (
    <>
      <IosSegmentedControl<NoiseDesign["kind"]>
        label={messages.Type}
        value={noise.kind}
        options={[
          { value: "grain", label: messages.Grain },
          { value: "turbulence", label: messages.Turbulence },
        ]}
        onChange={function changeKind(kind) {
          onChange({ ...noise, kind });
        }}
      />
      <IosListSection
        className="px-0"
        footer={
          messages[
            "Grain is drawn pixel by pixel as a PNG; turbulence uses a tiny SVG filter that stays small as CSS."
          ]
        }
      >
        <ToolColorRow
          label={messages["Base Color"]}
          value={noise.base}
          onChange={function changeBase(base) {
            onChange({ ...noise, base });
          }}
        />
        <IosSwitchRow
          label={messages["Color Noise"]}
          checked={noise.colored}
          onCheckedChange={function changeColored(colored) {
            onChange({ ...noise, colored });
          }}
        />
        <ToolSliderRow
          label={messages.Opacity}
          min={1}
          max={100}
          value={noise.opacity}
          formatValue={formatPercent}
          onChange={function changeOpacity(opacity) {
            onChange({ ...noise, opacity });
          }}
        />
        <ToolSliderRow
          label={messages.Frequency}
          min={1}
          max={100}
          value={noise.frequency}
          onChange={function changeFrequency(frequency) {
            onChange({ ...noise, frequency });
          }}
        />
      </IosListSection>
      <button
        type="button"
        className={`${iosChipButtonClassName} self-center`}
        onClick={function reseed() {
          onChange({ ...noise, seed: Math.floor(Math.random() * 100_000) });
        }}
      >
        {messages.Randomize}
      </button>
    </>
  );
}
