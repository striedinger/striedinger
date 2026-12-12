"use client";
import type * as React from "react";

import { RefreshIcon } from "@workspace/icons/refresh-icon";
import { Text } from "@workspace/ui/components/text";
import { cn } from "@workspace/ui/lib/utils";
import { useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { PaletteGeneratorMessageKey } from "./palette-generator-messages";

import { iosChipButtonClassName } from "../../../../../../components/ios/ios-button-styles";
import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { downloadBlob } from "../../../../../../lib/download-blob";
import { occurrenceKey, ownKeys } from "../../../../../../lib/values";
import { CodeOutput } from "../shared/code-output";
import {
  formatHex,
  oklchToRgbInGamut,
  parseColor,
  readableTextColor,
  type Rgba,
} from "../shared/color";
import { ColorFieldRow } from "../shared/color-field-row";
import { downloadText } from "../shared/download-text";
import { SwatchStrip } from "../shared/swatch-strip";
import { createTintsAndShades } from "../shared/tints-and-shades";
import {
  createColorScale,
  createHarmony,
  createRandomPalette,
  formatCssVariables,
  formatPaletteJson,
  formatPaletteSvg,
  formatTailwindConfig,
  formatTailwindTheme,
  harmonyTypes,
  toTokenName,
  type HarmonyType,
  type PaletteEntry,
} from "./palette";
import { PaletteSwatch } from "./palette-swatch";
import { renderSvgPng } from "./render-svg-png";

interface PaletteGeneratorProps {
  readonly messages: ToolMessages<PaletteGeneratorMessageKey>;
}

const harmonyLabels = {
  complementary: "Complementary",
  analogous: "Analogous",
  triadic: "Triadic",
  tetradic: "Tetradic",
  "split-complementary": "Split complementary",
  monochromatic: "Monochromatic",
} as const satisfies Record<HarmonyType, PaletteGeneratorMessageKey>;

const exportSources = {
  scale: "Color scale",
  harmony: "Harmony",
  tints: "Tints",
  shades: "Shades",
  random: "Random palette",
} as const satisfies Record<string, PaletteGeneratorMessageKey>;

type ExportSource = keyof typeof exportSources;

const initialRandomPalette: readonly Rgba[] = [
  { l: 0.42, c: 0.09, h: 250 },
  { l: 0.62, c: 0.13, h: 220 },
  { l: 0.78, c: 0.1, h: 190 },
  { l: 0.9, c: 0.06, h: 160 },
  { l: 0.7, c: 0.16, h: 40 },
].map(function createColor(color: { readonly l: number; readonly c: number; readonly h: number }) {
  return oklchToRgbInGamut({ ...color, alpha: 1 });
});

function describeTextColor(color: Rgba) {
  return formatHex(readableTextColor(color));
}

function numberEntries(colors: readonly Rgba[]): PaletteEntry[] {
  return colors.map(function createEntry(color, index) {
    return { name: String(index + 1), color };
  });
}

export function PaletteGenerator({ messages }: PaletteGeneratorProps): React.JSX.Element {
  const [baseHex, setBaseHex] = useState("#007aff");
  const [harmony, setHarmony] = useState<HarmonyType>("analogous");
  const [anchorBase, setAnchorBase] = useState(true);
  const [randomColors, setRandomColors] = useState(initialRandomPalette);
  const [locked, setLocked] = useState<readonly boolean[]>([false, false, false, false, false]);
  const [exportSource, setExportSource] = useState<ExportSource>("scale");
  const [tokenName, setTokenName] = useState("brand");
  const [pngError, setPngError] = useState(false);
  const base = parseColor(baseHex) ?? { r: 0, g: 0.48, b: 1, alpha: 1 };
  const harmonyColors = createHarmony(base, harmony);
  const scale = createColorScale(base, anchorBase);
  const { tints, shades } = createTintsAndShades(base, 9);
  const entriesBySource: Record<ExportSource, PaletteEntry[]> = {
    scale: scale.map(function createEntry(entry) {
      return { name: String(entry.step), color: entry.color };
    }),
    harmony: numberEntries(harmonyColors),
    tints: numberEntries(tints),
    shades: numberEntries(shades),
    random: numberEntries(randomColors),
  };
  const entries = entriesBySource[exportSource];
  const svg = formatPaletteSvg(entries);
  const fileName = `${toTokenName(tokenName)}-palette`;

  async function downloadPng() {
    setPngError(false);
    try {
      downloadBlob(await renderSvgPng(svg, entries.length * 120, 160), `${fileName}.png`);
    } catch {
      setPngError(true);
    }
  }

  function renderSwatches(colors: readonly { readonly color: Rgba; readonly label: string }[]) {
    return colors.map(function renderSwatch(entry, index) {
      const hex = formatHex(entry.color);
      return (
        <PaletteSwatch
          key={`${String(index)}-${hex}`}
          hex={hex}
          label={entry.label}
          textColor={describeTextColor(entry.color)}
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
        />
      );
    });
  }

  const nextKey = occurrenceKey();
  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-3">
          <IosListSection className="px-0">
            <ColorFieldRow label={messages["Base color"]} value={baseHex} onChange={setBaseHex} />
            <ToolSelectRow
              label={messages.Harmony}
              value={harmony}
              options={harmonyTypes.map(function createOption(type) {
                return { value: type, label: messages[harmonyLabels[type]] };
              })}
              onChange={setHarmony}
            />
          </IosListSection>
          <button
            type="button"
            className={cn(iosChipButtonClassName, "gap-1.5 self-start [&_svg]:size-4")}
            onClick={function randomizeBase() {
              setBaseHex(
                formatHex(
                  oklchToRgbInGamut({
                    l: 0.45 + Math.random() * 0.3,
                    c: 0.08 + Math.random() * 0.14,
                    h: Math.random() * 360,
                    alpha: 1,
                  }),
                ),
              );
            }}
          >
            <RefreshIcon aria-hidden="true" />
            {messages["Random Color"]}
          </button>
        </div>
        <section className="flex flex-col gap-2" aria-label={messages.Harmony}>
          <Text
            as="h2"
            className="px-5 text-ios-subheadline font-semibold text-ios-secondary-label"
          >
            {messages[harmonyLabels[harmony]]}
          </Text>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            {renderSwatches(
              harmonyColors.map(function label(color, index) {
                return { color, label: String(index + 1) };
              }),
            )}
          </div>
        </section>
      </div>
      <section className="flex flex-col gap-2" aria-label={messages["Color scale"]}>
        <Text as="h2" className="px-5 text-ios-subheadline font-semibold text-ios-secondary-label">
          {messages["Color scale"]}
        </Text>
        <div className="grid grid-cols-4 gap-2 sm:grid-cols-6 lg:grid-cols-11">
          {renderSwatches(
            scale.map(function label(entry) {
              return { color: entry.color, label: String(entry.step) };
            }),
          )}
        </div>
        <IosListSection
          className="px-0"
          footer={
            messages["Generated in OKLCH with an even lightness curve, like Tailwind's palettes."]
          }
        >
          <IosSwitchRow
            label={messages["Keep base color in the scale"]}
            checked={anchorBase}
            onCheckedChange={setAnchorBase}
          />
        </IosListSection>
      </section>
      <div className="flex flex-col gap-4">
        <SwatchStrip
          label={messages.Tints}
          selectLabel={messages.Use}
          colors={tints.map(function mapFormatHex(entryValue) {
            return formatHex(entryValue);
          })}
          onSelect={setBaseHex}
        />
        <SwatchStrip
          label={messages.Shades}
          selectLabel={messages.Use}
          colors={shades.map(function mapFormatHex(entryValue) {
            return formatHex(entryValue);
          })}
          onSelect={setBaseHex}
        />
      </div>
      <section className="flex flex-col gap-2" aria-label={messages["Random palette"]}>
        <div className="flex items-end justify-between gap-3 px-5">
          <Text as="h2" className="text-ios-subheadline font-semibold text-ios-secondary-label">
            {messages["Random palette"]}
          </Text>
          <button
            type="button"
            className={cn(iosChipButtonClassName, "gap-1.5 [&_svg]:size-4")}
            onClick={function regenerate() {
              setRandomColors(createRandomPalette(randomColors, locked, Math.random));
            }}
          >
            <RefreshIcon aria-hidden="true" />
            {messages.Regenerate}
          </button>
        </div>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
          {randomColors.map(function renderRandom(color, index) {
            const hex = formatHex(color);
            const isLocked = locked[index] === true;
            return (
              <PaletteSwatch
                key={nextKey(hex)}
                hex={hex}
                label={String(index + 1)}
                textColor={describeTextColor(color)}
                copyLabel={messages.Copy}
                copiedLabel={messages.Copied}
                lock={{
                  isLocked,
                  label: `${messages.Lock} ${String(index + 1)}`,
                  onToggle: function toggleLock() {
                    setLocked(
                      locked.map(function toggle(value, slot) {
                        return slot === index ? !value : value;
                      }),
                    );
                  },
                }}
              />
            );
          })}
        </div>
        <Text className="px-5 text-ios-footnote text-ios-secondary-label">
          {messages["Locked colors stay when you regenerate."]}
        </Text>
      </section>
      <div className="grid gap-6 lg:grid-cols-2">
        <IosListSection
          className="px-0"
          header={messages.Export}
          footer={pngError ? messages["Something went wrong. Try again."] : undefined}
        >
          <ToolSelectRow
            label={messages.Palette}
            value={exportSource}
            options={ownKeys(exportSources).map(function createOption(source) {
              return { value: source, label: messages[exportSources[source]] };
            })}
            onChange={setExportSource}
          />
          <ToolTextInputRow label={messages.Name} value={tokenName} onChange={setTokenName} />
          <li className="flex flex-wrap gap-2 px-4 py-2.5">
            <button
              type="button"
              className={iosChipButtonClassName}
              onClick={function saveSvg() {
                downloadText(svg, `${fileName}.svg`, "image/svg+xml");
              }}
            >
              {messages["Download SVG"]}
            </button>
            <button
              type="button"
              className={iosChipButtonClassName}
              onClick={function savePng() {
                void downloadPng();
              }}
            >
              {messages["Download PNG"]}
            </button>
          </li>
        </IosListSection>
        <CodeOutput
          heading={messages.Export}
          formatLabel={messages.Format}
          copyLabel={messages.Copy}
          copiedLabel={messages.Copied}
          size="md"
          options={[
            {
              id: "css",
              label: messages["CSS variables"],
              value: formatCssVariables(entries, tokenName),
            },
            {
              id: "tailwind-theme",
              label: "Tailwind v4",
              value: formatTailwindTheme(entries, tokenName),
            },
            {
              id: "tailwind-config",
              label: messages["Tailwind config"],
              value: formatTailwindConfig(entries, tokenName),
            },
            { id: "json", label: "JSON", value: formatPaletteJson(entries, tokenName) },
            { id: "svg", label: "SVG", value: svg },
          ]}
        />
      </div>
    </div>
  );
}
