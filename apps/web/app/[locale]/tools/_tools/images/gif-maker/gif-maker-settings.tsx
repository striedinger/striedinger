"use client";
import type * as React from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { GifMakerMessageKey } from "./gif-maker-messages";
import type { GifFit, GifPaletteMode, GifSettings, GifTiming } from "./gif-settings";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { IosSegmentedControl } from "../../../../../../components/ios/ios-segmented-control";
import { IosSwitchRow } from "../../../../../../components/ios/ios-switch-row";
import { ToolColorRow } from "../../../../../../components/tools/tool-color-row";
import { formatMessage } from "../../../../../../components/tools/tool-messages";
import { ToolNumberRow } from "../../../../../../components/tools/tool-number-row";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { ToolSliderRow } from "../../../../../../components/tools/tool-slider-row";

interface GifMakerSettingsProps {
  readonly messages: ToolMessages<GifMakerMessageKey>;
  readonly onChange: (update: Partial<GifSettings>) => void;
  readonly settings: GifSettings;
}

const playCounts = ["0", "1", "2", "3", "5", "10"] as const;

export function GifMakerSettings({
  messages,
  onChange,
  settings,
}: GifMakerSettingsProps): React.JSX.Element {
  return (
    <>
      <div className="flex flex-col gap-2">
        <IosSegmentedControl<GifTiming>
          label={messages.Timing}
          value={settings.timing}
          options={[
            { value: "delay", label: messages.Delay },
            { value: "fps", label: messages["Frame Rate"] },
          ]}
          onChange={function changeTiming(timing) {
            onChange({ timing });
          }}
        />
        <IosListSection
          className="px-0"
          footer={messages["Leave a frame's delay empty to use the timing above."]}
        >
          {settings.timing === "delay" ? (
            <ToolSliderRow
              label={messages.Delay}
              min={20}
              max={2000}
              step={10}
              value={settings.delay}
              formatValue={function formatDelay(value) {
                return formatMessage(messages["{value} ms"], { value });
              }}
              onChange={function changeDelay(delay) {
                onChange({ delay });
              }}
            />
          ) : (
            <ToolSliderRow
              label={messages["Frame Rate"]}
              min={1}
              max={50}
              value={settings.fps}
              formatValue={function formatFps(value) {
                return formatMessage(messages["{value} fps"], { value });
              }}
              onChange={function changeFps(fps) {
                onChange({ fps });
              }}
            />
          )}
          <ToolSelectRow
            label={messages.Plays}
            value={
              playCounts.find(function matches(count) {
                return Number(count) === settings.playCount;
              }) ?? "0"
            }
            options={playCounts.map(function createOption(value) {
              return {
                value,
                label:
                  value === "0"
                    ? messages.Forever
                    : value === "1"
                      ? messages.Once
                      : formatMessage(messages["{count} times"], { count: value }),
              };
            })}
            onChange={function changePlays(value) {
              onChange({ playCount: Number(value) });
            }}
          />
        </IosListSection>
      </div>
      <IosListSection className="px-0" header={messages["Output Size"]}>
        <ToolNumberRow
          label={messages.Width}
          min={1}
          max={1600}
          step={1}
          unit="px"
          value={settings.width}
          onChange={function changeWidth(width) {
            onChange({ width });
          }}
        />
        <ToolNumberRow
          label={messages.Height}
          min={1}
          max={1600}
          step={1}
          unit="px"
          value={settings.height}
          onChange={function changeHeight(height) {
            onChange({ height });
          }}
        />
        <ToolSelectRow<GifFit>
          label={messages.Fit}
          value={settings.fit}
          options={[
            { value: "contain", label: messages.Contain },
            { value: "cover", label: messages.Cover },
            { value: "stretch", label: messages.Stretch },
          ]}
          onChange={function changeFit(fit) {
            onChange({ fit });
          }}
        />
        <IosSwitchRow
          label={messages["Transparent Background"]}
          checked={settings.transparent}
          onCheckedChange={function changeTransparency(transparent) {
            onChange({ transparent });
          }}
        />
        {settings.transparent ? null : (
          <ToolColorRow
            label={messages.Background}
            value={settings.background}
            onChange={function changeBackground(background) {
              onChange({ background });
            }}
          />
        )}
      </IosListSection>
      <IosListSection
        className="px-0"
        header={messages.Colors}
        footer={
          messages[
            "A shared palette keeps colors steady between frames; a palette per frame suits very different images. Dithering smooths gradients but makes files larger."
          ]
        }
      >
        <ToolSliderRow
          label={messages.Colors}
          min={2}
          max={256}
          value={settings.colors}
          onChange={function changeColors(colors) {
            onChange({ colors });
          }}
        />
        <ToolSelectRow<GifPaletteMode>
          label={messages.Palette}
          value={settings.paletteMode}
          options={[
            { value: "global", label: messages.Shared },
            { value: "frame", label: messages["Per Frame"] },
          ]}
          onChange={function changePaletteMode(paletteMode) {
            onChange({ paletteMode });
          }}
        />
        <IosSwitchRow
          label={messages.Dithering}
          checked={settings.dither}
          onCheckedChange={function changeDither(dither) {
            onChange({ dither });
          }}
        />
        <IosSwitchRow
          label={messages["Optimize with gifsicle"]}
          checked={settings.optimize}
          onCheckedChange={function changeOptimize(optimize) {
            onChange({ optimize });
          }}
        />
        {settings.optimize ? (
          <ToolSliderRow
            label={messages["Lossy Compression"]}
            min={0}
            max={200}
            step={10}
            value={settings.lossy}
            onChange={function changeLossy(lossy) {
              onChange({ lossy });
            }}
          />
        ) : null}
      </IosListSection>
    </>
  );
}
