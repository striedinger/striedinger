"use client";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { CssStyleGeneratorMessageKey } from "./css-style-generator-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { CodeOutput } from "../shared/code-output";
import { ColorFieldRow } from "../shared/color-field-row";
import { fontStackLabels, fontStacks, getFontStack, type FontStackId } from "../shared/font-stacks";
import {
  buttonVariants,
  formatButtonCss,
  formatButtonTailwind,
  type ButtonOptions,
  type ButtonVariant,
} from "./css-styles";
import { ScopedStyle } from "./scoped-style";
import { usePreviewClass } from "./use-preview-class";

interface ButtonEditorProps {
  messages: ToolMessages<CssStyleGeneratorMessageKey>;
}

const variantLabels = {
  solid: "Solid",
  outline: "Outline",
  soft: "Soft",
  ghost: "Ghost",
  "neo-brutal": "Neo-brutalism",
  gradient: "Gradient",
} as const satisfies Record<ButtonVariant, CssStyleGeneratorMessageKey>;

function formatPixels(value: number) {
  return `${String(value)}px`;
}

/** A button in six styles with hover, active, and focus states. */
export function ButtonEditor({ messages }: ButtonEditorProps) {
  const [options, setOptions] = useState<ButtonOptions>({
    color: "#007aff",
    fontSize: 16,
    fontWeight: 600,
    paddingX: 22,
    paddingY: 12,
    radius: 12,
    secondColor: "#af52de",
    variant: "solid",
  });
  const [label, setLabel] = useState(messages["Get Started"]);
  const [fontId, setFontId] = useState<FontStackId>("system");
  const previewClass = usePreviewClass("button-preview");

  function update(changes: Partial<ButtonOptions>) {
    setOptions({ ...options, ...changes });
  }

  const fontDeclaration = `\n.${previewClass} { font-family: ${getFontStack(fontId)}; }`;

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="flex flex-col gap-6">
        <ScopedStyle css={formatButtonCss(options, `.${previewClass}`) + fontDeclaration} />
        <div className="flex flex-col gap-2">
          <div className="flex min-h-56 items-center justify-center rounded-ios-xl bg-white p-10 shadow-ios-raised">
            <button type="button" className={previewClass}>
              {label}
            </button>
          </div>
          <Text className="px-5 text-ios-footnote text-ios-secondary-label">
            {messages["Hover, press, or tab to the button to try its states."]}
          </Text>
        </div>
        <CodeOutput
          heading="CSS"
          formatLabel={messages.Format}
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
          size="md"
          options={[
            {
              id: "css",
              label: "CSS",
              value: formatButtonCss(options).replace(
                ".button {\n",
                `.button {\n  font-family: ${getFontStack(fontId)};\n`,
              ),
            },
            { id: "tailwind", label: "Tailwind", value: formatButtonTailwind(options) },
          ]}
        />
      </div>
      <IosListSection className="px-0">
        <ToolSelectRow
          label={messages.Variant}
          value={options.variant}
          options={buttonVariants.map(function createOption(variant) {
            return { value: variant, label: messages[variantLabels[variant]] };
          })}
          onChange={function changeVariant(variant) {
            update({ variant });
          }}
        />
        <ToolTextInputRow label={messages.Label} value={label} onChange={setLabel} />
        <ColorFieldRow
          label={messages.Color}
          value={options.color}
          onChange={function changeColor(color) {
            update({ color: color.slice(0, 7) });
          }}
        />
        {options.variant === "gradient" ? (
          <ColorFieldRow
            label={messages["Second color"]}
            value={options.secondColor}
            onChange={function changeSecond(secondColor) {
              update({ secondColor: secondColor.slice(0, 7) });
            }}
          />
        ) : null}
        <ToolSelectRow
          label={messages.Font}
          value={fontId}
          options={fontStacks.map(function createOption(entry) {
            return { value: entry.id, label: messages[fontStackLabels[entry.id]] };
          })}
          onChange={setFontId}
        />
        <ToolSliderRow
          label={messages["Horizontal padding"]}
          min={4}
          max={48}
          value={options.paddingX}
          formatValue={formatPixels}
          onChange={function changePaddingX(paddingX) {
            update({ paddingX });
          }}
        />
        <ToolSliderRow
          label={messages["Vertical padding"]}
          min={2}
          max={32}
          value={options.paddingY}
          formatValue={formatPixels}
          onChange={function changePaddingY(paddingY) {
            update({ paddingY });
          }}
        />
        <ToolSliderRow
          label={messages["Corner radius"]}
          min={0}
          max={40}
          value={options.radius}
          formatValue={formatPixels}
          onChange={function changeRadius(radius) {
            update({ radius });
          }}
        />
        <ToolSliderRow
          label={messages["Font size"]}
          min={10}
          max={32}
          value={options.fontSize}
          formatValue={formatPixels}
          onChange={function changeFontSize(fontSize) {
            update({ fontSize });
          }}
        />
        <ToolSliderRow
          label={messages.Weight}
          min={100}
          max={900}
          step={100}
          value={options.fontWeight}
          onChange={function changeWeight(fontWeight) {
            update({ fontWeight });
          }}
        />
      </IosListSection>
    </div>
  );
}
