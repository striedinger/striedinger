"use client";
import type * as React from "react";

import { TextFormatIcon } from "@workspace/icons/text-format-icon";
import { Text } from "@workspace/ui/components/text";
import { useEffect, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { FontInspectorMessageKey } from "./font-inspector-messages";
import type { LoadedFont } from "./load-font-file";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosValueRow } from "../../../../../../components/ios/ios-value-row";
import { ToolFileButton } from "../../../../../../components/tools/tool-file-button";
import { ToolFilePicker } from "../../../../../../components/tools/tool-file-picker";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";
import { ToolTextInputRow } from "../../../../../../components/tools/tool-text-input-row";
import { formatBytes } from "../../../../../../lib/format-bytes";
import { GlyphDetail, type GlyphDetailLabels } from "./glyph-detail";
import { GlyphGrid } from "./glyph-grid";
import { formatCodePoint } from "./inspect-font";
import { loadFontFile } from "./load-font-file";

interface FontInspectorProps {
  readonly messages: ToolMessages<FontInspectorMessageKey>;
}

const fontAccept = ".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2";
const specimenSizes = [12, 16, 24, 32, 48, 72, 96] as const;

export function FontInspector({ messages }: FontInspectorProps): React.JSX.Element {
  const [loaded, setLoaded] = useState<LoadedFont | undefined>();
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(false);
  const [previewText, setPreviewText] = useState(
    messages["The quick brown fox jumps over the lazy dog"],
  );
  const [axisValues, setAxisValues] = useState<Readonly<Record<string, number>>>({});
  const [selectedGlyph, setSelectedGlyph] = useState(0);

  useEffect(
    function registerFace(): (() => void) | undefined {
      if (!loaded) return undefined;
      document.fonts.add(loaded.face);
      return function unregisterFace() {
        document.fonts.delete(loaded.face);
      };
    },
    [loaded],
  );

  async function openFile(file: File) {
    setIsLoading(true);
    setError(false);
    try {
      const next = await loadFontFile(file);
      setLoaded(next);
      setSelectedGlyph(0);
      setAxisValues(
        Object.fromEntries(
          (next.metadata?.axes ?? []).map(function readDefault(axis) {
            return [axis.tag, axis.defaultValue];
          }),
        ),
      );
    } catch {
      setError(true);
    } finally {
      setIsLoading(false);
    }
  }

  function openFirst(files: readonly File[]) {
    const [file] = files;
    if (file) void openFile(file);
  }

  const errorText = error ? (
    <Text role="alert" className="px-5 text-ios-footnote text-ios-red">
      {messages["This file isn't a font this tool can read."]}
    </Text>
  ) : null;

  if (!loaded) {
    return (
      <>
        <ToolFilePicker
          accept={fontAccept}
          icon={<TextFormatIcon />}
          labels={{
            title: messages["Open a Font"],
            description:
              messages[
                "Open a TTF, OTF, WOFF, or WOFF2 file to preview it and inspect its glyphs."
              ],
            choose: messages["Choose Font"],
            drop: messages["Drop a font file to open it"],
            note: messages["Your files stay on this device."],
          }}
          onFiles={openFirst}
        />
        {isLoading ? (
          <Text aria-live="polite" className="px-5 text-ios-footnote text-ios-secondary-label">
            {messages["Processing…"]}
          </Text>
        ) : null}
        {errorText}
      </>
    );
  }

  const { metadata, font } = loaded;
  const variationSettings = Object.entries(axisValues)
    .map(function formatAxis([tag, value]: readonly [string, number]) {
      return `"${tag}" ${String(value)}`;
    })
    .join(", ");
  const previewStyle = {
    fontFamily: `"${loaded.family}", system-ui`,
    ...(variationSettings ? { fontVariationSettings: variationSettings } : {}),
  };
  const glyphLabels: GlyphDetailLabels = {
    glyph: messages.Glyph,
    name: messages.Name,
    index: messages["Glyph index"],
    codePoints: messages["Code points"],
    advanceWidth: messages["Advance width"],
    leftSideBearing: messages["Left side bearing"],
    bounds: messages.Bounds,
    noCodePoint: messages["No code point"],
  };
  const metadataRows = metadata
    ? ([
        [messages.Family, metadata.family],
        [messages.Style, metadata.subfamily],
        [messages["Full name"], metadata.fullName],
        [messages.Version, metadata.version],
        [messages.Designer, metadata.designer],
        [messages.Manufacturer, metadata.manufacturer],
        [messages.License, metadata.license],
        [messages["License URL"], metadata.licenseUrl],
        [messages.Copyright, metadata.copyright],
        [messages.Outlines, metadata.outlines],
        [messages["Units per em"], String(metadata.unitsPerEm)],
        [messages.Glyphs, String(metadata.glyphCount)],
        [
          messages["Weight class"],
          metadata.weightClass === undefined ? "" : String(metadata.weightClass),
        ],
        [messages.Ascender, String(metadata.ascender)],
        [messages.Descender, String(metadata.descender)],
      ] as const)
    : [];

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Text className="min-w-0 truncate px-1 text-ios-title3 font-semibold text-ios-label">
          {metadata && metadata.fullName !== "" ? metadata.fullName : loaded.fileName}
        </Text>
        <ToolFileButton
          accept={fontAccept}
          label={messages["Choose Another"]}
          onFiles={openFirst}
        />
      </div>
      {errorText}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="flex flex-col gap-6">
          <IosListSection className="px-0" header={messages["Font information"]}>
            <IosValueRow label={messages.Name} value={loaded.fileName} />
            <IosValueRow label={messages.Format} value={loaded.format.toUpperCase()} />
            <IosValueRow label={messages.Size} value={formatBytes(loaded.fileSize)} />
            {metadataRows
              .filter(function hasValue([, value]) {
                return value !== "";
              })
              .map(function renderRow([label, value]) {
                return <IosValueRow key={label} label={label} value={value} />;
              })}
          </IosListSection>
          {font ? null : (
            <Text className="px-5 text-ios-footnote text-ios-secondary-label">
              {
                messages[
                  "Glyph inspection isn't available for WOFF2 files. The preview uses your browser's own decoder."
                ]
              }
            </Text>
          )}
          {metadata && metadata.axes.length > 0 ? (
            <IosListSection className="px-0" header={messages["Variable axes"]}>
              {metadata.axes.map(function renderAxis(axis) {
                return (
                  <ToolSliderRow
                    key={axis.tag}
                    label={`${axis.name} (${axis.tag})`}
                    min={axis.minValue}
                    max={axis.maxValue}
                    step={axis.maxValue - axis.minValue > 20 ? 1 : 0.1}
                    value={axisValues[axis.tag] ?? axis.defaultValue}
                    onChange={function changeAxis(value) {
                      setAxisValues({ ...axisValues, [axis.tag]: value });
                    }}
                  />
                );
              })}
            </IosListSection>
          ) : null}
          {metadata ? (
            <section className="flex flex-col gap-2" aria-label={messages["OpenType features"]}>
              <Text
                as="h2"
                className="px-5 text-ios-subheadline font-semibold text-ios-secondary-label"
              >
                {messages["OpenType features"]}
              </Text>
              {metadata.features.length > 0 ? (
                <ul className="flex flex-wrap gap-1.5 px-1">
                  {metadata.features.map(function renderFeature(tag) {
                    return (
                      <li
                        key={tag}
                        className="rounded-full bg-ios-fill px-2.5 py-1 font-mono text-ios-footnote text-ios-label"
                      >
                        {tag}
                      </li>
                    );
                  })}
                </ul>
              ) : (
                <Text className="px-5 text-ios-footnote text-ios-secondary-label">
                  {messages["No OpenType features"]}
                </Text>
              )}
            </section>
          ) : null}
        </div>
        <div className="flex flex-col gap-6">
          <IosListSection className="px-0" header={messages.Specimen}>
            <ToolTextInputRow
              label={messages["Preview text"]}
              value={previewText}
              onChange={setPreviewText}
            />
          </IosListSection>
          <section
            aria-label={messages.Specimen}
            className="flex flex-col gap-3 overflow-hidden rounded-ios-xl bg-ios-grouped-cell p-4"
          >
            {specimenSizes.map(function renderSize(size) {
              return (
                <div key={size} className="flex min-w-0 flex-col">
                  <Text
                    as="span"
                    className="text-ios-caption2 text-ios-secondary-label tabular-nums"
                  >
                    {`${String(size)}px`}
                  </Text>
                  <p
                    className="truncate text-ios-label"
                    style={{ ...previewStyle, fontSize: size, lineHeight: 1.25 }}
                  >
                    {previewText}
                  </p>
                </div>
              );
            })}
          </section>
        </div>
      </div>
      {font ? (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="flex flex-col gap-2" aria-label={messages.Glyphs}>
            <Text
              as="h2"
              className="px-5 text-ios-subheadline font-semibold text-ios-secondary-label"
            >
              {`${messages.Glyphs} · ${String(font.glyphs.length)}`}
            </Text>
            <GlyphGrid
              font={font}
              label={messages.Glyphs}
              selectedIndex={selectedGlyph}
              onSelect={setSelectedGlyph}
            />
          </section>
          <GlyphDetail
            font={font}
            index={Math.min(selectedGlyph, font.glyphs.length - 1)}
            labels={glyphLabels}
          />
        </div>
      ) : null}
      {loaded.coverage.length > 0 ? (
        <IosListSection className="px-0" header={messages["Character set"]}>
          {loaded.coverage.map(function renderBlock(block) {
            return (
              <li
                key={block.start}
                className="relative flex flex-col gap-1.5 px-4 py-2.5 not-last:after:absolute not-last:after:right-0 not-last:after:bottom-0 not-last:after:left-4 not-last:after:h-px not-last:after:scale-y-50 not-last:after:bg-ios-separator"
              >
                <span className="flex items-baseline justify-between gap-3">
                  <Text as="span" className="text-ios-body text-ios-label">
                    {block.name}
                  </Text>
                  <Text
                    as="span"
                    className="shrink-0 text-ios-footnote text-ios-secondary-label tabular-nums"
                  >
                    {`${formatMessage(messages["{covered} of {total}"], { covered: block.covered, total: block.total })} · ${formatCodePoint(block.start)}`}
                  </Text>
                </span>
                <span aria-hidden="true" className="h-1 overflow-hidden rounded-full bg-ios-fill">
                  <span
                    className="block h-full rounded-full bg-ios-tint"
                    style={{
                      width: `${String(Math.min(100, (block.covered / block.total) * 100))}%`,
                    }}
                  />
                </span>
              </li>
            );
          })}
        </IosListSection>
      ) : null}
    </div>
  );
}
