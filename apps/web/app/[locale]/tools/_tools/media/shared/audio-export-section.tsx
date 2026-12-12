"use client";
import type * as React from "react";

import { useEffect, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { AudioExportMessageKey } from "./audio-export-messages";
import type { AudioExportFormat, AudioExportSettings } from "./audio-export-settings";
import type * as EncodeCompressedAudioModule from "./encode-compressed-audio";
import type { CompressedAudioFormat } from "./encode-compressed-audio";
import type { WavBitDepth } from "./wav";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { consumeResult } from "../../../../../../lib/consume-result";
import { isOneOf } from "../../../../../../lib/values";
import { exportSampleRates } from "./audio-export-settings";
import { wavBitDepths } from "./wav";

interface AudioExportSectionProps {
  readonly channelCount: number;
  readonly messages: ToolMessages<AudioExportMessageKey>;
  readonly onChange: (settings: AudioExportSettings) => void;
  readonly originalSampleRate: number;
  readonly settings: AudioExportSettings;
  readonly showSampleRate?: boolean;
}

const formatLabelKeys = {
  m4a: "M4A (AAC)",
  wav: "WAV (uncompressed)",
  webm: "WebM (Opus)",
} as const satisfies Record<AudioExportFormat, AudioExportMessageKey>;

const bitDepthLabelKeys = {
  16: "16-bit",
  24: "24-bit",
  32: "32-bit float",
} as const satisfies Record<WavBitDepth, AudioExportMessageKey>;

export function AudioExportSection({
  channelCount,
  messages,
  onChange,
  originalSampleRate,
  settings,
  showSampleRate = true,
}: AudioExportSectionProps): React.JSX.Element {
  const [compressedFormats, setCompressedFormats] = useState<readonly CompressedAudioFormat[]>([]);

  useEffect(
    function probeEncoders() {
      let isCurrent = true;
      void consumeResult(
        import("./encode-compressed-audio").then(function probe<
          ModuleType extends typeof EncodeCompressedAudioModule,
        >(module: Readonly<ModuleType>) {
          return module.getCompressedAudioFormats(channelCount);
        }),
        function storeFormats(formats: readonly ("m4a" | "webm")[]) {
          if (isCurrent) setCompressedFormats(formats);
        },
      ).catch(function noCompressedFormats() {});
      return function ignoreLateResult() {
        isCurrent = false;
      };
    },
    [channelCount],
  );

  const formats: AudioExportFormat[] = ["wav", ...compressedFormats];

  return (
    <IosListSection
      className="px-0"
      header={messages.Export}
      footer={messages["Compressed formats appear when this browser can encode them."]}
    >
      <ToolSelectRow
        label={messages.Format}
        value={settings.format}
        options={formats.map(function createOption(format) {
          return { label: messages[formatLabelKeys[format]], value: format };
        })}
        onChange={function changeFormat(format) {
          onChange({ ...settings, format });
        }}
      />
      {settings.format === "wav" ? (
        <ToolSelectRow
          label={messages["Bit Depth"]}
          value={String(settings.bitDepth)}
          options={wavBitDepths.map(function createOption(bitDepth) {
            return { label: messages[bitDepthLabelKeys[bitDepth]], value: String(bitDepth) };
          })}
          onChange={function changeBitDepth(value) {
            const bitDepth = Number(value);
            if (isOneOf(wavBitDepths, bitDepth)) onChange({ ...settings, bitDepth });
          }}
        />
      ) : null}
      {showSampleRate ? (
        <ToolSelectRow
          label={messages["Sample Rate"]}
          value={settings.sampleRate === null ? "original" : String(settings.sampleRate)}
          options={[
            { label: `${messages.Original} (${originalSampleRate} Hz)`, value: "original" },
            ...exportSampleRates.map(function createOption(rate) {
              return { label: `${rate} Hz`, value: String(rate) };
            }),
          ]}
          onChange={function changeSampleRate(value) {
            onChange({ ...settings, sampleRate: value === "original" ? null : Number(value) });
          }}
        />
      ) : null}
    </IosListSection>
  );
}
