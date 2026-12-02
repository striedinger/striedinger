"use client";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { CssUnitsMessageKey } from "./css-units-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { roundTo } from "../shared/color";
import {
  convertViewportUnit,
  devicePresets,
  viewportUnits,
  type DevicePresetId,
  type ViewportUnit,
} from "./css-units";

interface ViewportConverterProps {
  messages: ToolMessages<CssUnitsMessageKey>;
}

type DeviceChoice = DevicePresetId | "custom";

function positiveOr(value: number, fallback: number) {
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

/** Viewport units to pixels and back for a device's viewport. */
export function ViewportConverter({ messages }: ViewportConverterProps) {
  const [device, setDevice] = useState<DeviceChoice>("iphone-16");
  const [width, setWidth] = useState(393);
  const [height, setHeight] = useState(852);
  const [toolbar, setToolbar] = useState(84);
  const [toolbarsVisible, setToolbarsVisible] = useState(true);
  const [value, setValue] = useState(100);
  const [unit, setUnit] = useState<ViewportUnit>("dvh");
  const context = {
    width: positiveOr(width, 393),
    height: positiveOr(height, 852),
    dynamicToolbarHeight: Math.max(0, Number.isFinite(toolbar) ? toolbar : 0),
    toolbarsVisible,
  };

  function describeDevice(preset: (typeof devicePresets)[number]) {
    const size = `${String(preset.width)} × ${String(preset.height)}`;
    if (preset.name) return `${preset.name} · ${size}`;
    return `${preset.id === "laptop" ? messages.Laptop : messages.Desktop} · ${size}`;
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="flex flex-col gap-6">
        <IosListSection
          className="px-0"
          footer={
            messages[
              "svh uses the height with toolbars showing, lvh without, and dvh follows them as they show and hide. Toolbar heights are estimates."
            ]
          }
        >
          <ToolSelectRow
            label={messages.Device}
            value={device}
            options={[
              ...devicePresets.map(function createOption(preset) {
                return { value: preset.id as DeviceChoice, label: describeDevice(preset) };
              }),
              { value: "custom" as DeviceChoice, label: messages.Custom },
            ]}
            onChange={function chooseDevice(choice) {
              setDevice(choice);
              const preset = devicePresets.find(function isPreset(entry) {
                return entry.id === choice;
              });
              if (!preset) return;
              setWidth(preset.width);
              setHeight(preset.height);
              setToolbar(preset.toolbar);
            }}
          />
          <ToolNumberRow
            label={messages.Width}
            unit="px"
            min={1}
            value={width}
            onChange={function changeWidth(next) {
              setWidth(next);
              setDevice("custom");
            }}
          />
          <ToolNumberRow
            label={messages.Height}
            unit="px"
            min={1}
            value={height}
            onChange={function changeHeight(next) {
              setHeight(next);
              setDevice("custom");
            }}
          />
          <ToolNumberRow
            label={messages["Collapsible toolbar height"]}
            unit="px"
            min={0}
            value={toolbar}
            onChange={setToolbar}
          />
          <IosSwitchRow
            label={messages["Toolbars visible"]}
            checked={toolbarsVisible}
            onCheckedChange={setToolbarsVisible}
          />
        </IosListSection>
        <IosListSection className="px-0">
          <ToolNumberRow label={messages.Value} value={value} onChange={setValue} />
          <ToolSelectRow
            label={messages.Unit}
            value={unit}
            options={viewportUnits.map(function createOption(entry) {
              return { value: entry, label: entry };
            })}
            onChange={setUnit}
          />
        </IosListSection>
      </div>
      <IosListSection className="px-0" header={messages["Converted values"]}>
        {viewportUnits.map(function renderUnit(target) {
          const converted = Number.isFinite(value)
            ? `${String(roundTo(convertViewportUnit(value, unit, target, context), 3))}${target}`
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
  );
}
