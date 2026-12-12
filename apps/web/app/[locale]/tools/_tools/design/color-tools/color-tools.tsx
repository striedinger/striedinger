"use client";
import type * as React from "react";

import { RefreshIcon } from "@workspace/icons/refresh-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useState, useSyncExternalStore } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { ColorToolsMessageKey } from "./color-tools-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolCopyValueRow } from "../../../../../../components/tools/tool-copy-value-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolPreviewSurface } from "../../../../../../components/tools/tool-preview-surface";
import {
  colorFormats,
  findNearestNamedColor,
  formatColor,
  formatHex,
  formatOpaqueHex,
  hsvToRgb,
  parseColor,
  toPickerColor,
  type ColorFormat,
  type Hsva,
} from "../shared/color";
import { ColorFieldRow } from "../shared/color-field-row";
import { SwatchStrip } from "../shared/swatch-strip";
import { createTintsAndShades } from "../shared/tints-and-shades";
import { ChannelSlider } from "./channel-slider";
import { addRecentColor, createRandomColor } from "./random-color";
import { SaturationValueArea } from "./saturation-value-area";

interface ColorToolsProps {
  readonly messages: ToolMessages<ColorToolsMessageKey>;
}

interface EyeDropperConstructor {
  new (): { readonly open: () => Promise<{ readonly sRGBHex: string }> };
}

const formatLabels = {
  hex: "HEX",
  rgb: "RGB",
  hsl: "HSL",
  hsv: "HSV / HSB",
  hwb: "HWB",
  lab: "LAB",
  lch: "LCH",
  oklab: "OKLAB",
  oklch: "OKLCH",
  cmyk: "CMYK",
} as const satisfies Record<ColorFormat, string>;

const hueTrack =
  "linear-gradient(to right, #f00 0%, #ff0 16.67%, #0f0 33.33%, #0ff 50%, #00f 66.67%, #f0f 83.33%, #f00 100%)";

function getEyeDropper() {
  return window.EyeDropper;
}

function subscribeToNothing() {
  return function unsubscribe() {};
}

function hasEyeDropper() {
  return getEyeDropper() !== undefined;
}

function hasNoEyeDropper() {
  return false;
}

export function ColorTools({ messages }: ColorToolsProps): React.JSX.Element {
  const [color, setColor] = useState<Hsva>({ h: 211, s: 1, v: 1, alpha: 1 });
  const [recentColors, setRecentColors] = useState<readonly string[]>([]);
  const [lockHue, setLockHue] = useState(false);
  const [lockSaturation, setLockSaturation] = useState(false);
  const isEyeDropperSupported = useSyncExternalStore(
    subscribeToNothing,
    hasEyeDropper,
    hasNoEyeDropper,
  );
  const rgb = hsvToRgb(color);
  const hex = formatHex(rgb);
  const opaqueHex = formatOpaqueHex(rgb);
  const nearest = findNearestNamedColor(rgb);
  const { tints, shades } = createTintsAndShades(rgb, 9);

  function remember(value: string) {
    setRecentColors(function addColor(current) {
      return addRecentColor(current, value);
    });
  }

  function applyHex(value: string) {
    const parsed = parseColor(value);
    if (!parsed) return;
    setColor(toPickerColor(parsed, color.h));
    remember(formatHex(parsed));
  }

  async function pickFromScreen() {
    const EyeDropper = getEyeDropper();
    if (!EyeDropper) return;
    try {
      const result = await new EyeDropper().open();
      applyHex(result.sRGBHex);
    } catch {}
  }

  function randomize() {
    const next = createRandomColor(
      color,
      { hue: lockHue, saturation: lockSaturation },
      Math.random,
    );
    setColor(next);
    remember(formatHex(hsvToRgb(next)));
  }

  function rememberCurrent() {
    remember(hex);
  }

  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="flex flex-col gap-6">
        <div className="flex flex-col gap-4 rounded-ios-xl bg-ios-grouped-cell p-4">
          <SaturationValueArea
            hue={color.h}
            saturation={color.s}
            value={color.v}
            thumbColor={opaqueHex}
            label={messages["Saturation and brightness"]}
            valueText={formatMessage(
              messages["Saturation {saturation}%, brightness {brightness}%"],
              {
                saturation: Math.round(color.s * 100),
                brightness: Math.round(color.v * 100),
              },
            )}
            onChange={function updateSaturationValue(saturation, value) {
              setColor({ ...color, s: saturation, v: value });
            }}
            onChangeEnd={rememberCurrent}
          />
          <ChannelSlider
            label={messages.Hue}
            background={hueTrack}
            max={360}
            step={1}
            value={color.h}
            valueText={`${String(Math.round(color.h))}°`}
            thumbColor={formatOpaqueHex(hsvToRgb({ h: color.h, s: 1, v: 1, alpha: 1 }))}
            onChange={function updateHue(hue) {
              setColor({ ...color, h: hue });
            }}
            onChangeEnd={rememberCurrent}
          />
          <ChannelSlider
            checkerboard
            label={messages.Opacity}
            background={`linear-gradient(to right, transparent, ${opaqueHex})`}
            max={1}
            step={0.01}
            value={color.alpha}
            valueText={`${String(Math.round(color.alpha * 100))}%`}
            thumbColor={hex}
            onChange={function updateAlpha(alpha) {
              setColor({ ...color, alpha: Math.round(alpha * 100) / 100 });
            }}
            onChangeEnd={rememberCurrent}
          />
          <div className="flex flex-wrap items-center gap-2">
            <ToolPreviewSurface className="size-11 shrink-0 rounded-ios-md p-0">
              <span className="absolute inset-0" style={{ backgroundColor: hex }} />
            </ToolPreviewSurface>
            <button
              type="button"
              className={cn(iosChipButtonClassName, "gap-1.5 [&_svg]:size-4")}
              onClick={randomize}
            >
              <RefreshIcon aria-hidden="true" />
              {messages["Random Color"]}
            </button>
            {isEyeDropperSupported ? (
              <button
                type="button"
                className={iosChipButtonClassName}
                onClick={function startPicking() {
                  void pickFromScreen();
                }}
              >
                {messages["Pick from Screen"]}
              </button>
            ) : null}
          </div>
        </div>
        <IosListSection
          className="px-0"
          footer={
            messages["Type any CSS color: HEX, RGB, HSL, HWB, LAB, LCH, OKLCH, CMYK, or a name."]
          }
        >
          <ColorFieldRow
            label={messages.Color}
            value={hex}
            onChange={function updateFromField(value) {
              const parsed = parseColor(value);
              if (parsed) setColor(toPickerColor(parsed, color.h));
            }}
          />
        </IosListSection>
        <IosListSection className="px-0" header={messages.Random}>
          <IosSwitchRow
            label={messages["Lock hue"]}
            checked={lockHue}
            onCheckedChange={setLockHue}
          />
          <IosSwitchRow
            label={messages["Lock saturation"]}
            checked={lockSaturation}
            onCheckedChange={setLockSaturation}
          />
        </IosListSection>
      </div>
      <div className="flex flex-col gap-6">
        <IosListSection
          className="px-0"
          header={messages.Formats}
          footer={messages["Everything runs on this device. Nothing is uploaded."]}
        >
          {colorFormats.map(function renderFormat(format) {
            return (
              <ToolCopyValueRow
                key={format}
                monospace
                label={formatLabels[format]}
                value={formatColor(rgb, format)}
                copyLabel={messages.Copy}
                copiedLabel={messages.Copied}
              />
            );
          })}
          <ToolCopyValueRow
            label={
              nearest.distance < 0.001
                ? `${messages["Nearest named color"]} · ${messages["Exact match"]}`
                : messages["Nearest named color"]
            }
            value={nearest.name}
            monospace
            copyLabel={messages.Copy}
            copiedLabel={messages.Copied}
          />
        </IosListSection>
        <div className="flex flex-col gap-4">
          <SwatchStrip
            label={messages.Tints}
            selectLabel={messages.Use}
            colors={tints.map(function mapFormatHex(entryValue) {
              return formatHex(entryValue);
            })}
            onSelect={applyHex}
          />
          <SwatchStrip
            label={messages.Shades}
            selectLabel={messages.Use}
            colors={shades.map(function mapFormatHex(entryValue) {
              return formatHex(entryValue);
            })}
            onSelect={applyHex}
          />
        </div>
        {recentColors.length > 0 ? (
          <section className="flex flex-col gap-1.5" aria-label={messages["Recent colors"]}>
            <Text as="h2" className="px-1 text-ios-footnote text-ios-secondary-label">
              {messages["Recent colors"]}
            </Text>
            <div className="flex flex-wrap gap-2">
              {recentColors.map(function renderRecent(recent) {
                return (
                  <button
                    key={recent}
                    type="button"
                    title={recent}
                    aria-label={`${messages.Use} ${recent}`}
                    className="size-9 rounded-full shadow-ios-raised ring-1 ring-ios-separator outline-none ring-inset focus-visible:ring-2 focus-visible:ring-ios-tint active:scale-95"
                    style={{ backgroundColor: recent }}
                    onClick={function useRecent() {
                      applyHex(recent);
                    }}
                  />
                );
              })}
            </div>
          </section>
        ) : null}
      </div>
    </div>
  );
}

declare global {
  interface Window {
    readonly EyeDropper?: EyeDropperConstructor;
  }
}
