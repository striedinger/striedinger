"use client";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { CssStyleGeneratorMessageKey } from "./css-style-generator-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { CodeOutput } from "../shared/code-output";
import { ColorFieldRow } from "../shared/color-field-row";
import { formatNeoBrutalCss, formatNeoBrutalTailwind, type NeoBrutalOptions } from "./css-styles";
import { ScopedStyle } from "./scoped-style";
import { usePreviewClass } from "./use-preview-class";

interface NeoBrutalEditorProps {
  messages: ToolMessages<CssStyleGeneratorMessageKey>;
}

function opaque(hex: string) {
  return hex.slice(0, 7);
}

function formatPixels(value: number) {
  return `${String(value)}px`;
}

/** Neo-brutalism: flat color, thick borders, and a hard offset shadow that presses in. */
export function NeoBrutalEditor({ messages }: NeoBrutalEditorProps) {
  const [options, setOptions] = useState<NeoBrutalOptions>({
    borderColor: "#000000",
    borderWidth: 3,
    radius: 10,
    shadowColor: "#000000",
    shadowX: 6,
    shadowY: 6,
    surface: "#ffde59",
    textColor: "#000000",
  });
  const [background, setBackground] = useState("#fdf6e3");
  const previewClass = usePreviewClass("neo-brutal-preview");

  function update(changes: Partial<NeoBrutalOptions>) {
    setOptions({ ...options, ...changes });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="flex flex-col gap-6">
        <ScopedStyle css={formatNeoBrutalCss(options, `.${previewClass}`)} />
        <div className="flex flex-col gap-2">
          <div
            className="flex min-h-80 items-center justify-center rounded-ios-xl p-10"
            style={{ backgroundColor: background }}
          >
            <button
              type="button"
              className={`${previewClass} flex flex-col gap-1 px-8 py-6 text-left`}
            >
              <span className="text-2xl font-black">{messages["Neo-brutalism"]}</span>
              <span className="text-sm font-medium">
                {messages["Hover and press the preview to try its states."]}
              </span>
            </button>
          </div>
        </div>
        <CodeOutput
          heading="CSS"
          formatLabel={messages.Format}
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
          size="md"
          options={[
            { id: "css", label: "CSS", value: formatNeoBrutalCss(options) },
            { id: "tailwind", label: "Tailwind", value: formatNeoBrutalTailwind(options) },
          ]}
        />
      </div>
      <div className="flex flex-col gap-2">
        <IosListSection className="px-0">
          <ColorFieldRow label={messages.Background} value={background} onChange={setBackground} />
          <ColorFieldRow
            label={messages.Surface}
            value={options.surface}
            onChange={function changeSurface(surface) {
              update({ surface: opaque(surface) });
            }}
          />
          <ColorFieldRow
            label={messages["Text color"]}
            value={options.textColor}
            onChange={function changeText(textColor) {
              update({ textColor: opaque(textColor) });
            }}
          />
          <ColorFieldRow
            label={messages["Border color"]}
            value={options.borderColor}
            onChange={function changeBorderColor(borderColor) {
              update({ borderColor: opaque(borderColor) });
            }}
          />
          <ToolSliderRow
            label={messages["Border width"]}
            min={0}
            max={8}
            value={options.borderWidth}
            formatValue={formatPixels}
            onChange={function changeBorderWidth(borderWidth) {
              update({ borderWidth });
            }}
          />
          <ColorFieldRow
            label={messages["Shadow color"]}
            value={options.shadowColor}
            onChange={function changeShadowColor(shadowColor) {
              update({ shadowColor: opaque(shadowColor) });
            }}
          />
          <ToolSliderRow
            label={messages["Horizontal offset"]}
            min={-16}
            max={16}
            value={options.shadowX}
            formatValue={formatPixels}
            onChange={function changeShadowX(shadowX) {
              update({ shadowX });
            }}
          />
          <ToolSliderRow
            label={messages["Vertical offset"]}
            min={-16}
            max={16}
            value={options.shadowY}
            formatValue={formatPixels}
            onChange={function changeShadowY(shadowY) {
              update({ shadowY });
            }}
          />
          <ToolSliderRow
            label={messages["Corner radius"]}
            min={0}
            max={32}
            value={options.radius}
            formatValue={formatPixels}
            onChange={function changeRadius(radius) {
              update({ radius });
            }}
          />
        </IosListSection>
        <Text className="px-5 text-ios-footnote text-ios-secondary-label">
          {messages["Hover and press the preview to try its states."]}
        </Text>
      </div>
    </div>
  );
}
