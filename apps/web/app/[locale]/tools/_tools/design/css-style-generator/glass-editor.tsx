"use client";

import { Text } from "@workspace/ui/components/text";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { CssStyleGeneratorMessageKey } from "./css-style-generator-messages";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { CodeOutput } from "../shared/code-output";
import { ColorFieldRow } from "../shared/color-field-row";
import { formatGlassCss, formatGlassTailwind, type GlassOptions } from "./css-styles";
import { ScopedStyle } from "./scoped-style";
import { usePreviewClass } from "./use-preview-class";

interface GlassEditorProps {
  messages: ToolMessages<CssStyleGeneratorMessageKey>;
}

const backdrops = {
  sunset:
    "radial-gradient(circle at 20% 30%, #ff5f6d 0 18%, transparent 19%), radial-gradient(circle at 80% 70%, #ffc371 0 22%, transparent 23%), linear-gradient(135deg, #845ec2, #ff6f91)",
  ocean:
    "radial-gradient(circle at 75% 25%, #6dd5ed 0 20%, transparent 21%), radial-gradient(circle at 25% 75%, #00c9a7 0 16%, transparent 17%), linear-gradient(160deg, #2193b0, #1e3c72)",
  aurora:
    "radial-gradient(circle at 30% 70%, #a8ff78 0 18%, transparent 19%), radial-gradient(circle at 70% 30%, #f9a8d4 0 20%, transparent 21%), linear-gradient(120deg, #0f2027, #2c5364)",
} as const;

type Backdrop = keyof typeof backdrops;

function formatPixels(value: number) {
  return `${String(value)}px`;
}

function formatPercent(value: number) {
  return `${String(Math.round(value * 100))}%`;
}

function formatSaturation(value: number) {
  return `${String(value)}%`;
}

/** Frosted glass: a translucent tint over a blurred, saturated backdrop. */
export function GlassEditor({ messages }: GlassEditorProps) {
  const [options, setOptions] = useState<GlassOptions>({
    blur: 16,
    border: true,
    borderOpacity: 0.35,
    opacity: 0.2,
    radius: 24,
    saturation: 180,
    shadow: true,
    tint: "#ffffff",
  });
  const [backdrop, setBackdrop] = useState<Backdrop>("sunset");
  const previewClass = usePreviewClass("glass-preview");

  function update(changes: Partial<GlassOptions>) {
    setOptions({ ...options, ...changes });
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="flex flex-col gap-6">
        <ScopedStyle css={formatGlassCss(options, `.${previewClass}`)} />
        <div
          className="flex min-h-80 items-center justify-center rounded-ios-xl p-8 shadow-ios-raised"
          style={{ background: backdrops[backdrop] }}
        >
          <div className={`${previewClass} flex w-full max-w-xs flex-col gap-1 p-6 text-white`}>
            <Text as="span" className="text-ios-title2 font-bold text-white">
              {messages["Frosted glass"]}
            </Text>
            <Text as="span" className="text-ios-subheadline text-white/85">
              {messages["Content behind the card shows through, blurred."]}
            </Text>
          </div>
        </div>
        <IosSegmentedControl
          label={messages.Background}
          value={backdrop}
          options={[
            { value: "sunset", label: messages.Sunset },
            { value: "ocean", label: messages.Ocean },
            { value: "aurora", label: messages.Aurora },
          ]}
          onChange={setBackdrop}
        />
        <CodeOutput
          heading="CSS"
          formatLabel={messages.Format}
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
          options={[
            { id: "css", label: "CSS", value: formatGlassCss(options) },
            { id: "tailwind", label: "Tailwind", value: formatGlassTailwind(options) },
          ]}
        />
      </div>
      <IosListSection className="px-0">
        <ToolSliderRow
          label={messages.Blur}
          min={0}
          max={40}
          value={options.blur}
          formatValue={formatPixels}
          onChange={function changeBlur(blur) {
            update({ blur });
          }}
        />
        <ToolSliderRow
          label={messages.Opacity}
          min={0}
          max={1}
          step={0.01}
          value={options.opacity}
          formatValue={formatPercent}
          onChange={function changeOpacity(opacity) {
            update({ opacity });
          }}
        />
        <ToolSliderRow
          label={messages.Saturation}
          min={100}
          max={200}
          value={options.saturation}
          formatValue={formatSaturation}
          onChange={function changeSaturation(saturation) {
            update({ saturation });
          }}
        />
        <ColorFieldRow
          label={messages.Tint}
          value={options.tint}
          onChange={function changeTint(tint) {
            update({ tint: tint.slice(0, 7) });
          }}
        />
        <ToolSliderRow
          label={messages["Corner radius"]}
          min={0}
          max={48}
          value={options.radius}
          formatValue={formatPixels}
          onChange={function changeRadius(radius) {
            update({ radius });
          }}
        />
        <IosSwitchRow
          label={messages.Border}
          checked={options.border}
          onCheckedChange={function changeBorder(border) {
            update({ border });
          }}
        />
        {options.border ? (
          <ToolSliderRow
            label={messages["Border opacity"]}
            min={0}
            max={1}
            step={0.01}
            value={options.borderOpacity}
            formatValue={formatPercent}
            onChange={function changeBorderOpacity(borderOpacity) {
              update({ borderOpacity });
            }}
          />
        ) : null}
        <IosSwitchRow
          label={messages.Shadow}
          checked={options.shadow}
          onCheckedChange={function changeShadow(shadow) {
            update({ shadow });
          }}
        />
      </IosListSection>
    </div>
  );
}
