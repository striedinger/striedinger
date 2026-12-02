"use client";

import { useEffect, useState } from "react";

import type { ToolMessages } from "../../../../../../components/tools/tool-messages";
import type { AudioExportMessageKey } from "./audio-export-messages";
import type { AudioExportFormat, AudioExportSettings } from "./audio-export-settings";
import type { CompressedAudioFormat } from "./encode-compressed-audio";
import type { WavBitDepth } from "./wav";

import { IosListSection } from "../../../../../../components/ios/ios-list-section";
import { ToolSelectRow } from "../../../../../../components/tools/tool-select-row";
import { exportSampleRates } from "./audio-export-settings";
import { wavBitDepths } from "./wav";

interface AudioExportSectionProps {
  channelCount: number;
  messages: ToolMessages<AudioExportMessageKey>;
  onChange: (settings: AudioExportSettings) => void;
  /** The clip's own rate, offered as "Original". */
  originalSampleRate: number;
  settings: AudioExportSettings;
  /** Hides the sample rate row for tools that choose the rate elsewhere. */
  showSampleRate?: boolean;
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

/** Export format, bit depth, and sample rate, offering only formats this browser can encode. */
export function AudioExportSection({
  channelCount,
  messages,
  onChange,
  originalSampleRate,
  settings,
  showSampleRate = true,
}: AudioExportSectionProps) {
  const [compressedFormats, setCompressedFormats] = useState<CompressedAudioFormat[]>([]);

  useEffect(
    function probeEncoders() {
      let isCurrent = true;
      void import("./encode-compressed-audio")
        .then(function probe(module) {
          return module.getCompressedAudioFormats(channelCount);
        })
        .then(function storeFormats(formats) {
          if (isCurrent) setCompressedFormats(formats);
          return undefined;
        })
        .catch(function noCompressedFormats() {
          return undefined;
        });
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
            onChange({ ...settings, bitDepth: Number(value) as WavBitDepth });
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
