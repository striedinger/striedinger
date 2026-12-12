"use client";
import type * as React from "react";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ShadowGeneratorMessageKey } from "./shadow-generator-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { CodeOutput } from "../shared/code-output";
import { ColorFieldRow } from "../shared/color-field-row";
import {
  boxShadowPresets,
  createBoxShadowPreset,
  createTextShadowPreset,
  formatBoxShadow,
  formatTailwindArbitrary,
  formatTextShadow,
  textShadowPresets,
  type BoxShadowPreset,
  type ShadowLayer,
  type TextShadowPreset,
} from "./shadow";
import { ShadowLayerEditor, type ShadowLayerEditorLabels } from "./shadow-layer-editor";
import { ShadowLayerList } from "./shadow-layer-list";

interface ShadowGeneratorProps {
  readonly messages: ToolMessages<ShadowGeneratorMessageKey>;
}

type ShadowMode = "box" | "text";

const boxPresetLabels = {
  soft: "Soft",
  elevation: "Elevation",
  neumorphic: "Neumorphic",
  sharp: "Sharp",
} as const satisfies Record<BoxShadowPreset, ShadowGeneratorMessageKey>;

const textPresetLabels = {
  extruded: "3D extruded",
  neon: "Neon glow",
  brutal: "Neo-brutal offset",
  outline: "Outline",
} as const satisfies Record<TextShadowPreset, ShadowGeneratorMessageKey>;

function formatPixels(value: number) {
  return `${String(value)}px`;
}

function createLayer(): ShadowLayer {
  return {
    id: crypto.randomUUID(),
    x: 0,
    y: 8,
    blur: 16,
    spread: 0,
    color: "#000000",
    opacity: 0.2,
    inset: false,
  };
}

interface LayerState {
  readonly layers: readonly ShadowLayer[];
  readonly selectedId: string;
}

function useLayerState(initial: readonly ShadowLayer[]) {
  const [state, setState] = useState<LayerState>({
    layers: initial,
    selectedId: initial[0]?.id ?? "",
  });
  const selectedIndex = state.layers.findIndex(function isSelected(layer) {
    return layer.id === state.selectedId;
  });
  const selected = state.layers[selectedIndex];

  function select(selectedId: string) {
    setState({ layers: state.layers, selectedId });
  }

  function replace(layers: readonly ShadowLayer[]) {
    setState({ layers, selectedId: layers[0]?.id ?? "" });
  }

  function add() {
    const layer = createLayer();
    setState({ layers: [...state.layers, layer], selectedId: layer.id });
  }

  function remove(id: string) {
    const layers = state.layers.filter(function isKept(layer) {
      return layer.id !== id;
    });
    setState({ layers, selectedId: layers[0]?.id ?? "" });
  }

  function update(changes: Partial<ShadowLayer>) {
    if (!selected) return;
    setState({
      layers: state.layers.with(selectedIndex, { ...selected, ...changes }),
      selectedId: state.selectedId,
    });
  }

  return {
    layers: state.layers,
    selectedId: state.selectedId,
    selected,
    select,
    replace,
    add,
    remove,
    update,
  };
}

export function ShadowGenerator({ messages }: ShadowGeneratorProps): React.JSX.Element {
  const [mode, setMode] = useState<ShadowMode>("box");
  const [background, setBackground] = useState("#eef1f6");
  const [elementColor, setElementColor] = useState("#ffffff");
  const [radius, setRadius] = useState(24);
  const [text, setText] = useState(messages.Shadow);
  const [fontSize, setFontSize] = useState(72);
  const [textColor, setTextColor] = useState("#ffffff");
  const [accent, setAccent] = useState("#ff2d55");
  const box = useLayerState(createBoxShadowPreset("soft", "#eef1f6"));
  const textLayers = useLayerState(createTextShadowPreset("brutal", "#ff2d55"));
  const active = mode === "box" ? box : textLayers;
  const boxShadow = formatBoxShadow(box.layers);
  const textShadow = formatTextShadow(textLayers.layers);
  const editorLabels: ShadowLayerEditorLabels = {
    offsetX: messages["Horizontal offset"],
    offsetY: messages["Vertical offset"],
    blur: messages.Blur,
    spread: messages.Spread,
    color: messages.Color,
    opacity: messages.Opacity,
    inset: messages.Inset,
  };

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="flex flex-col gap-6">
        <IosSegmentedControl
          label={messages.Mode}
          value={mode}
          options={[
            { value: "box", label: messages["Box shadow"] },
            { value: "text", label: messages["Text shadow"] },
          ]}
          onChange={setMode}
        />
        <figure
          aria-label={messages.Preview}
          className="flex min-h-72 items-center justify-center overflow-hidden rounded-ios-xl p-8 shadow-ios-raised"
          style={{ backgroundColor: background }}
        >
          {mode === "box" ? (
            <div
              className="size-40"
              style={{ backgroundColor: elementColor, borderRadius: radius, boxShadow }}
            />
          ) : (
            <p
              className="text-center leading-none font-black wrap-anywhere"
              style={{ color: textColor, fontSize, textShadow }}
            >
              {text}
            </p>
          )}
        </figure>
        <fieldset className="flex flex-wrap gap-2" aria-label={messages.Presets}>
          {mode === "box"
            ? boxShadowPresets.map(function renderPreset(preset) {
                return (
                  <button
                    key={preset}
                    type="button"
                    className={iosChipButtonClassName}
                    onClick={function applyPreset() {
                      box.replace(createBoxShadowPreset(preset, background));
                      if (preset === "neumorphic") setElementColor(background);
                    }}
                  >
                    {messages[boxPresetLabels[preset]]}
                  </button>
                );
              })
            : textShadowPresets.map(function renderPreset(preset) {
                return (
                  <button
                    key={preset}
                    type="button"
                    className={iosChipButtonClassName}
                    onClick={function applyPreset() {
                      textLayers.replace(createTextShadowPreset(preset, accent));
                    }}
                  >
                    {messages[textPresetLabels[preset]]}
                  </button>
                );
              })}
        </fieldset>
        <IosListSection className="px-0" header={messages.Preview}>
          <ColorFieldRow label={messages.Background} value={background} onChange={setBackground} />
          {mode === "box" ? (
            <>
              <ColorFieldRow
                label={messages["Element color"]}
                value={elementColor}
                onChange={setElementColor}
              />
              <ToolSliderRow
                label={messages["Corner radius"]}
                min={0}
                max={80}
                value={radius}
                formatValue={formatPixels}
                onChange={setRadius}
              />
            </>
          ) : (
            <>
              <ToolTextInputRow label={messages.Text} value={text} onChange={setText} />
              <ToolSliderRow
                label={messages.Size}
                min={16}
                max={160}
                value={fontSize}
                formatValue={formatPixels}
                onChange={setFontSize}
              />
              <ColorFieldRow
                label={messages["Text color"]}
                value={textColor}
                onChange={setTextColor}
              />
              <ColorFieldRow label={messages["Accent color"]} value={accent} onChange={setAccent} />
            </>
          )}
        </IosListSection>
      </div>
      <div className="flex flex-col gap-6">
        <ShadowLayerList
          heading={messages.Layers}
          layerLabel={messages["Layer {index}"]}
          addLabel={messages.Add}
          removeLabel={messages.Remove}
          layers={active.layers}
          selectedId={active.selectedId}
          onAdd={active.add}
          onRemove={active.remove}
          onSelect={active.select}
        />
        {active.selected ? (
          <ShadowLayerEditor
            heading={messages.Shadow}
            labels={editorLabels}
            layer={active.selected}
            variant={mode}
            onChange={active.update}
          />
        ) : null}
        <CodeOutput
          key={mode}
          heading="CSS"
          formatLabel={messages.Format}
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
          options={
            mode === "box"
              ? [
                  { id: "css", label: "CSS", value: `box-shadow: ${boxShadow};` },
                  {
                    id: "tailwind",
                    label: "Tailwind",
                    value: formatTailwindArbitrary("shadow", boxShadow),
                  },
                ]
              : [
                  { id: "css", label: "CSS", value: `text-shadow: ${textShadow};` },
                  {
                    id: "tailwind",
                    label: "Tailwind",
                    value: formatTailwindArbitrary("text-shadow", textShadow),
                  },
                ]
          }
        />
      </div>
    </div>
  );
}
