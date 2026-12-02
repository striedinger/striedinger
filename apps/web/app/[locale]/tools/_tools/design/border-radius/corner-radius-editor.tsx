"use client";

import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { BorderRadiusMessageKey } from "./border-radius-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { CodeOutput } from "../shared/code-output";
import { ColorFieldRow } from "../shared/color-field-row";
import {
  cornerNames,
  formatBorderRadius,
  uniformRadii,
  type CornerName,
  type CornerRadii,
  type RadiusUnit,
} from "./border-radius";
import { RadiusHandle } from "./radius-handle";

interface CornerRadiusEditorProps {
  messages: ToolMessages<BorderRadiusMessageKey>;
}

const cornerLabels = {
  topLeft: "Top left",
  topRight: "Top right",
  bottomRight: "Bottom right",
  bottomLeft: "Bottom left",
} as const satisfies Record<CornerName, BorderRadiusMessageKey>;

const horizontalEdges = {
  topLeft: { edge: "top", fromEnd: false },
  topRight: { edge: "top", fromEnd: true },
  bottomRight: { edge: "bottom", fromEnd: true },
  bottomLeft: { edge: "bottom", fromEnd: false },
} as const;

const verticalEdges = {
  topLeft: { edge: "left", fromEnd: false },
  topRight: { edge: "right", fromEnd: false },
  bottomRight: { edge: "right", fromEnd: true },
  bottomLeft: { edge: "left", fromEnd: true },
} as const;

/** Per-corner radius editing with linked, elliptical, and unit options and draggable handles. */
export function CornerRadiusEditor({ messages }: CornerRadiusEditorProps) {
  const [radii, setRadii] = useState<CornerRadii>(uniformRadii(32));
  const [isLinked, setIsLinked] = useState(true);
  const [isElliptical, setIsElliptical] = useState(false);
  const [unit, setUnit] = useState<RadiusUnit>("px");
  const [width, setWidth] = useState(240);
  const [height, setHeight] = useState(180);
  const [color, setColor] = useState("#5856d6");
  const boxWidth = Math.min(600, Math.max(20, width || 20));
  const boxHeight = Math.min(600, Math.max(20, height || 20));
  const value = formatBorderRadius(radii, unit);
  const limitX = unit === "%" ? 100 : boxWidth;
  const limitY = unit === "%" ? 100 : boxHeight;

  function setCorner(corner: CornerName, axis: "x" | "y" | "both", amount: number) {
    const next = Math.max(0, Math.round(amount));
    function changeCorner(current: CornerRadii[CornerName]) {
      if (axis === "both") return { x: next, y: next };
      return axis === "x"
        ? { x: next, y: isElliptical ? current.y : next }
        : { x: isElliptical ? current.x : next, y: next };
    }
    if (isLinked) {
      const changed = changeCorner(radii[corner]);
      setRadii({ topLeft: changed, topRight: changed, bottomRight: changed, bottomLeft: changed });
      return;
    }
    setRadii({ ...radii, [corner]: changeCorner(radii[corner]) });
  }

  function changeUnit(nextUnit: RadiusUnit) {
    if (nextUnit === unit) return;
    function convert(amount: number, size: number) {
      return Math.round(nextUnit === "%" ? (amount / size) * 100 : (amount / 100) * size);
    }
    const converted = Object.fromEntries(
      cornerNames.map(function convertCorner(corner) {
        return [
          corner,
          { x: convert(radii[corner].x, boxWidth), y: convert(radii[corner].y, boxHeight) },
        ];
      }),
    ) as Record<CornerName, { x: number; y: number }>;
    setRadii(converted);
    setUnit(nextUnit);
  }

  function formatAmount(amount: number) {
    return `${String(amount)}${unit}`;
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="flex flex-col gap-6">
        <div className="flex min-h-80 items-center justify-center rounded-ios-xl bg-ios-grouped-cell p-10">
          <div
            role="img"
            aria-label={messages.Preview}
            className="relative max-w-full"
            style={{ width: boxWidth, height: boxHeight }}
          >
            <div
              className="absolute inset-0"
              style={{ backgroundColor: color, borderRadius: value }}
            />
            {cornerNames.map(function renderHandles(corner) {
              const cornerLabel = messages[cornerLabels[corner]];
              const horizontal = horizontalEdges[corner];
              const vertical = verticalEdges[corner];
              const xFraction = Math.min(1, radii[corner].x / limitX);
              const yFraction = Math.min(1, radii[corner].y / limitY);
              return (
                <span key={corner} className="contents">
                  <RadiusHandle
                    edge={horizontal.edge}
                    fraction={horizontal.fromEnd ? 1 - xFraction : xFraction}
                    label={
                      isElliptical
                        ? formatMessage(messages["{corner} horizontal"], { corner: cornerLabel })
                        : cornerLabel
                    }
                    valueText={formatAmount(radii[corner].x)}
                    onChange={function dragHorizontal(fraction) {
                      setCorner(
                        corner,
                        isElliptical ? "x" : "both",
                        (horizontal.fromEnd ? 1 - fraction : fraction) * limitX,
                      );
                    }}
                  />
                  {isElliptical ? (
                    <RadiusHandle
                      edge={vertical.edge}
                      fraction={vertical.fromEnd ? 1 - yFraction : yFraction}
                      label={formatMessage(messages["{corner} vertical"], { corner: cornerLabel })}
                      valueText={formatAmount(radii[corner].y)}
                      onChange={function dragVertical(fraction) {
                        setCorner(
                          corner,
                          "y",
                          (vertical.fromEnd ? 1 - fraction : fraction) * limitY,
                        );
                      }}
                    />
                  ) : null}
                </span>
              );
            })}
          </div>
        </div>
        <CodeOutput
          heading="CSS"
          formatLabel={messages.Format}
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
          options={[
            { id: "css", label: "CSS", value: `border-radius: ${value};` },
            { id: "tailwind", label: "Tailwind", value: `rounded-[${value.replaceAll(" ", "_")}]` },
          ]}
        />
      </div>
      <div className="flex flex-col gap-6">
        <IosSegmentedControl
          label={messages.Unit}
          value={unit}
          options={[
            { value: "px", label: "px" },
            { value: "%", label: "%" },
          ]}
          onChange={changeUnit}
        />
        <IosListSection
          className="px-0"
          footer={messages["Drag the handles or focus one and use the arrow keys."]}
        >
          <IosSwitchRow
            label={messages["Link corners"]}
            checked={isLinked}
            onCheckedChange={setIsLinked}
          />
          <IosSwitchRow
            label={messages["Elliptical corners"]}
            checked={isElliptical}
            onCheckedChange={function changeElliptical(checked) {
              setIsElliptical(checked);
              if (!checked) {
                setRadii(
                  Object.fromEntries(
                    cornerNames.map(function makeCircular(corner) {
                      return [corner, { x: radii[corner].x, y: radii[corner].x }];
                    }),
                  ) as Record<CornerName, { x: number; y: number }>,
                );
              }
            }}
          />
        </IosListSection>
        <IosListSection className="px-0">
          {(isLinked ? (["topLeft"] as const) : cornerNames).map(
            function renderCornerSliders(corner) {
              const cornerLabel = isLinked
                ? messages["All corners"]
                : messages[cornerLabels[corner]];
              return (
                <span key={corner} className="contents">
                  <ToolSliderRow
                    label={
                      isElliptical
                        ? formatMessage(messages["{corner} horizontal"], { corner: cornerLabel })
                        : cornerLabel
                    }
                    min={0}
                    max={limitX}
                    value={radii[corner].x}
                    formatValue={formatAmount}
                    onChange={function changeHorizontal(amount) {
                      setCorner(corner, isElliptical ? "x" : "both", amount);
                    }}
                  />
                  {isElliptical ? (
                    <ToolSliderRow
                      label={formatMessage(messages["{corner} vertical"], { corner: cornerLabel })}
                      min={0}
                      max={limitY}
                      value={radii[corner].y}
                      formatValue={formatAmount}
                      onChange={function changeVertical(amount) {
                        setCorner(corner, "y", amount);
                      }}
                    />
                  ) : null}
                </span>
              );
            },
          )}
        </IosListSection>
        <IosListSection className="px-0" header={messages.Preview}>
          <ToolNumberRow
            label={messages.Width}
            unit="px"
            min={20}
            max={600}
            value={width}
            onChange={setWidth}
          />
          <ToolNumberRow
            label={messages.Height}
            unit="px"
            min={20}
            max={600}
            value={height}
            onChange={setHeight}
          />
          <ColorFieldRow label={messages.Color} value={color} onChange={setColor} />
        </IosListSection>
      </div>
    </div>
  );
}
