"use client";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { FluidUnit } from "../shared/fluid-size";
import type { TypeScaleMessageKey } from "./type-scale-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { CodeOutput } from "../shared/code-output";
import { fontStackLabels, fontStacks, getFontStack, type FontStackId } from "../shared/font-stacks";
import {
  createTypeScale,
  formatStepSize,
  formatTypeScaleCss,
  formatTypeScaleTailwindConfig,
  formatTypeScaleTailwindTheme,
  scaleRatios,
  type ScaleRatioId,
  type TypeScaleOutputOptions,
} from "./type-scale";

interface TypeScaleEditorProps {
  messages: ToolMessages<TypeScaleMessageKey>;
}

const ratioLabels = {
  "minor-second": "Minor second",
  "major-second": "Major second",
  "minor-third": "Minor third",
  "major-third": "Major third",
  "perfect-fourth": "Perfect fourth",
  "augmented-fourth": "Augmented fourth",
  "perfect-fifth": "Perfect fifth",
  "golden-ratio": "Golden ratio",
  "major-sixth": "Major sixth",
  "minor-seventh": "Minor seventh",
  "major-seventh": "Major seventh",
  octave: "Octave",
} as const satisfies Record<ScaleRatioId, TypeScaleMessageKey>;

type RatioChoice = ScaleRatioId | "custom";

function getRatio(choice: RatioChoice, custom: number) {
  if (choice === "custom") return custom > 1 ? custom : 1.2;
  return (
    scaleRatios.find(function isRatio(ratio) {
      return ratio.id === choice;
    })?.value ?? 1.2
  );
}

function positiveOr(value: number, fallback: number) {
  return Number.isFinite(value) && value > 0 ? value : fallback;
}

/** A modular type scale with a live specimen and CSS or Tailwind output. */
export function TypeScaleEditor({ messages }: TypeScaleEditorProps) {
  const [baseSize, setBaseSize] = useState(16);
  const [ratioChoice, setRatioChoice] = useState<RatioChoice>("major-third");
  const [customRatio, setCustomRatio] = useState(1.3);
  const [stepsUp, setStepsUp] = useState(5);
  const [stepsDown, setStepsDown] = useState(2);
  const [unit, setUnit] = useState<FluidUnit>("rem");
  const [rootSize, setRootSize] = useState(16);
  const [isFluid, setIsFluid] = useState(false);
  const [minViewport, setMinViewport] = useState(360);
  const [maxViewport, setMaxViewport] = useState(1280);
  const [minBaseSize, setMinBaseSize] = useState(15);
  const [minRatioChoice, setMinRatioChoice] = useState<RatioChoice>("minor-third");
  const [fontId, setFontId] = useState<FontStackId>("system");
  const [previewText, setPreviewText] = useState(
    messages["The quick brown fox jumps over the lazy dog"],
  );
  const ratio = getRatio(ratioChoice, customRatio);
  const scaleInput = {
    baseSize: Math.min(200, positiveOr(baseSize, 16)),
    ratio,
    stepsUp,
    stepsDown,
  };
  const steps = createTypeScale(scaleInput);
  const options: TypeScaleOutputOptions = {
    unit,
    rootSize: positiveOr(rootSize, 16),
    ...(isFluid
      ? {
          fluid: {
            minViewport: positiveOr(minViewport, 360),
            maxViewport: positiveOr(maxViewport, 1280),
            minScale: createTypeScale({
              ...scaleInput,
              baseSize: Math.min(200, positiveOr(minBaseSize, 15)),
              ratio: getRatio(minRatioChoice, customRatio),
            }),
          },
        }
      : {}),
  };
  const ratioOptions = [
    ...scaleRatios.map(function createOption(entry) {
      return {
        value: entry.id as RatioChoice,
        label: `${messages[ratioLabels[entry.id]]} · ${String(entry.value)}`,
      };
    }),
    { value: "custom" as RatioChoice, label: messages.Custom },
  ];

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="flex flex-col gap-6">
        <IosListSection className="px-0">
          <ToolNumberRow
            label={messages["Base size"]}
            unit="px"
            min={1}
            max={200}
            value={baseSize}
            onChange={setBaseSize}
          />
          <ToolSelectRow
            label={messages.Ratio}
            value={ratioChoice}
            options={ratioOptions}
            onChange={setRatioChoice}
          />
          {ratioChoice === "custom" ? (
            <ToolNumberRow
              label={messages["Custom ratio"]}
              min={1.01}
              max={4}
              step={0.001}
              value={customRatio}
              onChange={setCustomRatio}
            />
          ) : null}
          <ToolSliderRow
            label={messages["Steps up"]}
            min={0}
            max={8}
            value={stepsUp}
            onChange={setStepsUp}
          />
          <ToolSliderRow
            label={messages["Steps down"]}
            min={0}
            max={4}
            value={stepsDown}
            onChange={setStepsDown}
          />
        </IosListSection>
        <IosSegmentedControl
          label={messages.Unit}
          value={unit}
          options={[
            { value: "rem", label: "rem" },
            { value: "px", label: "px" },
          ]}
          onChange={setUnit}
        />
        <IosListSection
          className="px-0"
          footer={
            isFluid ? messages["Sizes scale between the two viewports with clamp()."] : undefined
          }
        >
          {unit === "rem" ? (
            <ToolNumberRow
              label={messages["Root font size"]}
              unit="px"
              min={1}
              value={rootSize}
              onChange={setRootSize}
            />
          ) : null}
          <IosSwitchRow
            label={messages["Fluid sizes"]}
            checked={isFluid}
            onCheckedChange={setIsFluid}
          />
          {isFluid ? (
            <>
              <ToolNumberRow
                label={messages["Minimum viewport"]}
                unit="px"
                min={1}
                value={minViewport}
                onChange={setMinViewport}
              />
              <ToolNumberRow
                label={messages["Maximum viewport"]}
                unit="px"
                min={1}
                value={maxViewport}
                onChange={setMaxViewport}
              />
              <ToolNumberRow
                label={messages["Base size at minimum"]}
                unit="px"
                min={1}
                value={minBaseSize}
                onChange={setMinBaseSize}
              />
              <ToolSelectRow
                label={messages["Ratio at minimum"]}
                value={minRatioChoice}
                options={ratioOptions}
                onChange={setMinRatioChoice}
              />
            </>
          ) : null}
        </IosListSection>
        <CodeOutput
          heading="CSS"
          formatLabel={messages.Format}
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
          size="md"
          options={[
            {
              id: "css",
              label: messages["CSS variables"],
              value: formatTypeScaleCss(steps, options),
            },
            {
              id: "tailwind-theme",
              label: "Tailwind v4",
              value: formatTypeScaleTailwindTheme(steps, options),
            },
            {
              id: "tailwind-config",
              label: messages["Tailwind config"],
              value: formatTypeScaleTailwindConfig(steps, options),
            },
          ]}
        />
      </div>
      <div className="flex flex-col gap-6">
        <IosListSection className="px-0">
          <ToolSelectRow
            label={messages.Font}
            value={fontId}
            options={fontStacks.map(function createOption(entry) {
              return { value: entry.id, label: messages[fontStackLabels[entry.id]] };
            })}
            onChange={setFontId}
          />
          <ToolTextInputRow
            label={messages["Preview text"]}
            value={previewText}
            onChange={setPreviewText}
          />
        </IosListSection>
        <section
          aria-label={messages.Preview}
          className="flex flex-col gap-4 overflow-hidden rounded-ios-xl bg-ios-grouped-cell p-4"
        >
          {steps.map(function renderStep(step) {
            return (
              <div key={step.step} className="flex min-w-0 flex-col gap-1">
                <Text
                  as="span"
                  family="mono"
                  className="text-ios-caption1 text-ios-secondary-label"
                >
                  {`${step.name} · ${String(Math.round(step.size * 100) / 100)}px · ${formatStepSize(step, { unit, rootSize: options.rootSize })} · ${formatMessage(messages["Line height {value}"], { value: step.lineHeight })}`}
                </Text>
                <p
                  className="truncate text-ios-label"
                  style={{
                    fontFamily: getFontStack(fontId),
                    fontSize: step.size,
                    lineHeight: step.lineHeight,
                  }}
                >
                  {previewText}
                </p>
              </div>
            );
          })}
        </section>
      </div>
    </div>
  );
}
