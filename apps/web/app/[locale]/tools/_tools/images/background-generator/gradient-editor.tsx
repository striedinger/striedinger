"use client";
import type * as React from "react";

import { Text } from "@workspace/ui/components/text";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { GradientDesign } from "./background-design";
import type { BackgroundGeneratorMessageKey } from "./background-generator-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolColorRow } from "../../../../../../components/tools/tool-color-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { formatDegrees, formatPercent } from "../generators-shared/format-units";

interface GradientEditorProps {
  readonly gradient: GradientDesign;
  readonly messages: ToolMessages<BackgroundGeneratorMessageKey>;
  readonly onChange: (gradient: GradientDesign) => void;
}

const maxStops = 6;

export function GradientEditor({
  gradient,
  messages,
  onChange,
}: GradientEditorProps): React.JSX.Element {
  return (
    <>
      <IosListSection className="px-0">
        <ToolSelectRow<GradientDesign["kind"]>
          label={messages.Type}
          value={gradient.kind}
          options={[
            { value: "linear", label: messages.Linear },
            { value: "radial-circle", label: messages.Circle },
            { value: "radial-ellipse", label: messages.Ellipse },
          ]}
          onChange={function changeKind(kind) {
            onChange({ ...gradient, kind });
          }}
        />
        {gradient.kind === "linear" ? (
          <ToolSliderRow
            label={messages.Angle}
            min={0}
            max={360}
            value={gradient.angle}
            formatValue={formatDegrees}
            onChange={function changeAngle(angle) {
              onChange({ ...gradient, angle });
            }}
          />
        ) : null}
      </IosListSection>
      {gradient.stops.map(function renderStop(stop, index) {
        const label = formatMessage(messages["Stop {number}"], { number: index + 1 });
        return (
          <IosListSection
            key={stop.id}
            className="px-0"
            header={
              <span className="flex items-center justify-between">
                <Text as="span">{label}</Text>
                {gradient.stops.length > 2 ? (
                  <button
                    type="button"
                    aria-label={`${messages.Remove} ${label}`}
                    className="text-ios-subheadline font-normal text-ios-red outline-none focus-visible:underline"
                    onClick={function removeStop() {
                      onChange({
                        ...gradient,
                        stops: gradient.stops.filter(function keepOthers(other) {
                          return other.id !== stop.id;
                        }),
                      });
                    }}
                  >
                    {messages.Remove}
                  </button>
                ) : null}
              </span>
            }
          >
            <ToolColorRow
              label={messages.Color}
              value={stop.color}
              onChange={function changeColor(color) {
                onChange({
                  ...gradient,
                  stops: gradient.stops.map(function updateStop(other) {
                    return other.id === stop.id ? { ...other, color } : other;
                  }),
                });
              }}
            />
            <ToolSliderRow
              label={messages.Position}
              min={0}
              max={100}
              value={stop.position}
              formatValue={formatPercent}
              onChange={function changePosition(position) {
                onChange({
                  ...gradient,
                  stops: gradient.stops.map(function updateStop(other) {
                    return other.id === stop.id ? { ...other, position } : other;
                  }),
                });
              }}
            />
          </IosListSection>
        );
      })}
      <button
        type="button"
        disabled={gradient.stops.length >= maxStops}
        className={`${iosChipButtonClassName} self-center`}
        onClick={function addStop() {
          onChange({
            ...gradient,
            stops: [...gradient.stops, { id: crypto.randomUUID(), color: "#ffffff", position: 50 }],
          });
        }}
      >
        {messages["Add Stop"]}
      </button>
    </>
  );
}
